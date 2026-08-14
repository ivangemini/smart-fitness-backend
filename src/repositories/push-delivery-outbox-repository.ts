import { and, asc, eq, isNull, lte, or, sql } from 'drizzle-orm';

import type {
  PushDeliveryMessage,
  PushDeviceRegistration,
} from '../modules/push-delivery/contracts.js';
import { pushDeliveryOutbox } from '../schema/push-delivery-outbox.js';
import { pushDeviceRegistrations } from '../schema/push-device-registrations.js';
import { BaseRepository } from './base.js';

const MAX_BATCH = 100;

export type EnqueuePushDeliveryInput = {
  deviceId: string;
  message: PushDeliveryMessage;
  now?: Date;
};

export type ClaimPushDeliveryInput = {
  jobId: string;
  claimToken: string;
  now: Date;
  leaseExpiresAt: Date;
};

export type PushDeliveryClaim = typeof pushDeliveryOutbox.$inferSelect;

export type PushDeliveryInvalidTokenResolution =
  'invalidated' | 'registration_rotated' | 'stale_claim';

const assertBoundedText = (
  value: string,
  field: string,
  maxLength: number,
): void => {
  if (!value || value.length > maxLength) {
    throw new Error(`invalid_push_outbox_${field}`);
  }
};

const assertEnqueueInput = (input: EnqueuePushDeliveryInput): void => {
  assertBoundedText(input.message.userId, 'user_id', 128);
  assertBoundedText(input.deviceId, 'device_id', 160);
  assertBoundedText(input.message.idempotencyKey, 'idempotency_key', 200);
  assertBoundedText(input.message.title, 'title', 240);
  assertBoundedText(input.message.body, 'body', 2000);
  if (input.message.destination !== undefined) {
    assertBoundedText(input.message.destination, 'destination', 512);
  }
};

const sameMessage = (
  row: PushDeliveryClaim,
  message: PushDeliveryMessage,
): boolean =>
  row.title === message.title &&
  row.body === message.body &&
  row.destination === (message.destination ?? null);

export class PushDeliveryOutboxRepository extends BaseRepository {
  async enqueue(input: EnqueuePushDeliveryInput): Promise<PushDeliveryClaim> {
    assertEnqueueInput(input);
    const now = input.now ?? new Date();

    return this.execute(async () => {
      const [created] = await this.db
        .insert(pushDeliveryOutbox)
        .values({
          userId: input.message.userId,
          deviceId: input.deviceId,
          idempotencyKey: input.message.idempotencyKey,
          title: input.message.title,
          body: input.message.body,
          destination: input.message.destination ?? null,
          status: 'pending',
          attemptCount: 0,
          nextAttemptAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning();
      if (created) return created;

      const [existing] = await this.db
        .select()
        .from(pushDeliveryOutbox)
        .where(
          and(
            eq(pushDeliveryOutbox.userId, input.message.userId),
            eq(pushDeliveryOutbox.deviceId, input.deviceId),
            eq(pushDeliveryOutbox.idempotencyKey, input.message.idempotencyKey),
          ),
        )
        .limit(1);
      if (!existing) throw new Error('push_outbox_enqueue_failed');
      if (!sameMessage(existing, input.message)) {
        throw new Error('push_outbox_idempotency_conflict');
      }
      return existing;
    }, 'Failed to enqueue push delivery');
  }

  async cancelUndelivered(input: {
    userId: string;
    idempotencyKey: string;
    now: Date;
    errorCode?: string;
  }): Promise<number> {
    assertBoundedText(input.userId, 'user_id', 128);
    assertBoundedText(input.idempotencyKey, 'idempotency_key', 200);
    const errorCode = input.errorCode ?? 'source_removed';
    assertBoundedText(errorCode, 'error_code', 80);

    return this.execute(async () => {
      const rows = await this.db
        .update(pushDeliveryOutbox)
        .set({
          status: 'terminal',
          claimToken: null,
          claimLeaseExpiresAt: null,
          providerMessageId: null,
          lastErrorCode: errorCode,
          deliveredAt: null,
          terminalAt: input.now,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(pushDeliveryOutbox.userId, input.userId),
            eq(pushDeliveryOutbox.idempotencyKey, input.idempotencyKey),
            or(
              eq(pushDeliveryOutbox.status, 'pending'),
              eq(pushDeliveryOutbox.status, 'retryable'),
              eq(pushDeliveryOutbox.status, 'claimed'),
            ),
          ),
        )
        .returning({ id: pushDeliveryOutbox.id });
      return rows.length;
    }, 'Failed to cancel undelivered push deliveries');
  }

  async listClaimable(now: Date, limit = 25): Promise<PushDeliveryClaim[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      throw new Error('invalid_push_outbox_batch_limit');
    }

    return this.execute(
      () =>
        this.db
          .select()
          .from(pushDeliveryOutbox)
          .where(
            or(
              and(
                or(
                  eq(pushDeliveryOutbox.status, 'pending'),
                  eq(pushDeliveryOutbox.status, 'retryable'),
                ),
                lte(pushDeliveryOutbox.nextAttemptAt, now),
              ),
              and(
                eq(pushDeliveryOutbox.status, 'claimed'),
                lte(pushDeliveryOutbox.claimLeaseExpiresAt, now),
              ),
            ),
          )
          .orderBy(
            asc(pushDeliveryOutbox.nextAttemptAt),
            asc(pushDeliveryOutbox.id),
          )
          .limit(limit),
      'Failed to list claimable push deliveries',
    );
  }

  async claim(
    input: ClaimPushDeliveryInput,
  ): Promise<PushDeliveryClaim | null> {
    if (input.leaseExpiresAt <= input.now) {
      throw new Error('invalid_push_outbox_lease');
    }

    return this.execute(async () => {
      const [claimed] = await this.db
        .update(pushDeliveryOutbox)
        .set({
          status: 'claimed',
          claimToken: input.claimToken,
          claimLeaseExpiresAt: input.leaseExpiresAt,
          attemptCount: sql`${pushDeliveryOutbox.attemptCount} + 1`,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(pushDeliveryOutbox.id, input.jobId),
            or(
              and(
                or(
                  eq(pushDeliveryOutbox.status, 'pending'),
                  eq(pushDeliveryOutbox.status, 'retryable'),
                ),
                lte(pushDeliveryOutbox.nextAttemptAt, input.now),
              ),
              and(
                eq(pushDeliveryOutbox.status, 'claimed'),
                lte(pushDeliveryOutbox.claimLeaseExpiresAt, input.now),
              ),
            ),
          ),
        )
        .returning();
      return claimed ?? null;
    }, 'Failed to claim push delivery');
  }

  async markDelivered(input: {
    jobId: string;
    claimToken: string;
    providerMessageId?: string;
    now: Date;
  }): Promise<boolean> {
    return this.finalizeClaim({
      jobId: input.jobId,
      claimToken: input.claimToken,
      set: {
        status: 'delivered',
        claimToken: null,
        claimLeaseExpiresAt: null,
        providerMessageId: input.providerMessageId ?? null,
        lastErrorCode: null,
        deliveredAt: input.now,
        terminalAt: null,
        updatedAt: input.now,
      },
    });
  }

  async markRetryable(input: {
    jobId: string;
    claimToken: string;
    errorCode: string;
    nextAttemptAt: Date;
    now: Date;
  }): Promise<boolean> {
    return this.finalizeClaim({
      jobId: input.jobId,
      claimToken: input.claimToken,
      set: {
        status: 'retryable',
        claimToken: null,
        claimLeaseExpiresAt: null,
        providerMessageId: null,
        lastErrorCode: input.errorCode,
        nextAttemptAt: input.nextAttemptAt,
        deliveredAt: null,
        terminalAt: null,
        updatedAt: input.now,
      },
    });
  }

  async markTerminal(input: {
    jobId: string;
    claimToken: string;
    errorCode: string;
    now: Date;
  }): Promise<boolean> {
    return this.finalizeClaim({
      jobId: input.jobId,
      claimToken: input.claimToken,
      set: {
        status: 'terminal',
        claimToken: null,
        claimLeaseExpiresAt: null,
        providerMessageId: null,
        lastErrorCode: input.errorCode,
        deliveredAt: null,
        terminalAt: input.now,
        updatedAt: input.now,
      },
    });
  }

  async resolveInvalidToken(input: {
    jobId: string;
    claimToken: string;
    registration: PushDeviceRegistration;
    errorCode: string;
    now: Date;
  }): Promise<PushDeliveryInvalidTokenResolution> {
    return this.execute(
      () =>
        this.inTransaction(async (tx) => {
          const [fencedJob] = await tx
            .update(pushDeliveryOutbox)
            .set({
              status: 'terminal',
              claimToken: null,
              claimLeaseExpiresAt: null,
              providerMessageId: null,
              lastErrorCode: input.errorCode,
              deliveredAt: null,
              terminalAt: input.now,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(pushDeliveryOutbox.id, input.jobId),
                eq(pushDeliveryOutbox.status, 'claimed'),
                eq(pushDeliveryOutbox.claimToken, input.claimToken),
              ),
            )
            .returning({
              id: pushDeliveryOutbox.id,
              userId: pushDeliveryOutbox.userId,
              deviceId: pushDeliveryOutbox.deviceId,
            });
          if (!fencedJob) return 'stale_claim';
          if (
            fencedJob.userId !== input.registration.userId ||
            fencedJob.deviceId !== input.registration.deviceId
          ) {
            throw new Error('push_outbox_registration_mismatch');
          }

          const invalidated = await tx
            .update(pushDeviceRegistrations)
            .set({ invalidatedAt: input.now, updatedAt: input.now })
            .where(
              and(
                eq(pushDeviceRegistrations.userId, input.registration.userId),
                eq(
                  pushDeviceRegistrations.deviceId,
                  input.registration.deviceId,
                ),
                eq(
                  pushDeviceRegistrations.provider,
                  input.registration.provider,
                ),
                eq(pushDeviceRegistrations.token, input.registration.token),
                isNull(pushDeviceRegistrations.invalidatedAt),
              ),
            )
            .returning({ id: pushDeviceRegistrations.id });
          if (invalidated.length > 0) return 'invalidated';

          await tx
            .update(pushDeliveryOutbox)
            .set({
              status: 'retryable',
              claimToken: null,
              claimLeaseExpiresAt: null,
              providerMessageId: null,
              lastErrorCode: 'registration_rotated',
              nextAttemptAt: input.now,
              attemptCount: sql`greatest(${pushDeliveryOutbox.attemptCount} - 1, 0)`,
              deliveredAt: null,
              terminalAt: null,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(pushDeliveryOutbox.id, fencedJob.id),
                eq(pushDeliveryOutbox.status, 'terminal'),
              ),
            );
          return 'registration_rotated';
        }),
      'Failed to resolve invalid push token',
    );
  }

  private async finalizeClaim(input: {
    jobId: string;
    claimToken: string;
    set: Partial<typeof pushDeliveryOutbox.$inferInsert>;
  }): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(pushDeliveryOutbox)
        .set(input.set)
        .where(
          and(
            eq(pushDeliveryOutbox.id, input.jobId),
            eq(pushDeliveryOutbox.status, 'claimed'),
            eq(pushDeliveryOutbox.claimToken, input.claimToken),
          ),
        )
        .returning({ id: pushDeliveryOutbox.id });
      return rows.length > 0;
    }, 'Failed to finalize push delivery claim');
  }
}
