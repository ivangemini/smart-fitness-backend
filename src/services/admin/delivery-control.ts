import { and, desc, eq, inArray } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { createPushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import { pushDeliveryOutbox } from '../../schema/push-delivery-outbox.js';
import {
  recordAdminAuditEvent,
  type AdminPrincipal,
} from './access-control.js';

export type AdminDeliveryJob = {
  id: string;
  status: 'retryable' | 'terminal';
  attemptCount: number;
  lastErrorCode: string | null;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
  hasActiveRegistration: boolean;
};

const toJob = (
  row: typeof pushDeliveryOutbox.$inferSelect,
  hasActiveRegistration: boolean,
): AdminDeliveryJob => ({
  id: row.id,
  status: row.status as AdminDeliveryJob['status'],
  attemptCount: row.attemptCount,
  lastErrorCode: row.lastErrorCode,
  nextAttemptAt: row.nextAttemptAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  hasActiveRegistration,
});

export class AdminDeliveryControlService {
  constructor(private readonly db: Database) {}

  async listFailedJobs(limit: number) {
    const rows = await this.db
      .select()
      .from(pushDeliveryOutbox)
      .where(inArray(pushDeliveryOutbox.status, ['retryable', 'terminal']))
      .orderBy(desc(pushDeliveryOutbox.updatedAt), desc(pushDeliveryOutbox.id))
      .limit(limit);
    const registrations = createPushDeviceRegistrationStore(this.db);
    const jobs = await Promise.all(
      rows.map(async (row) =>
        toJob(
          row,
          (await registrations.getActiveForDevice(row.userId, row.deviceId)) !==
            null,
        ),
      ),
    );
    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      jobs,
    };
  }

  async retryJob(input: {
    actor: AdminPrincipal;
    requestId: string;
    jobId: string;
  }) {
    return this.db.transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(pushDeliveryOutbox)
        .where(eq(pushDeliveryOutbox.id, input.jobId))
        .limit(1);
      if (!job) {
        throw new AppError(
          404,
          'ADMIN_DELIVERY_JOB_NOT_FOUND',
          'Delivery job not found',
        );
      }
      if (job.status !== 'retryable' && job.status !== 'terminal') {
        throw new AppError(
          409,
          'ADMIN_DELIVERY_JOB_NOT_RETRYABLE',
          'Only retryable or terminal delivery jobs can be retried manually',
        );
      }

      const registration = await createPushDeviceRegistrationStore(
        tx,
      ).getActiveForDevice(job.userId, job.deviceId);
      if (!registration) {
        throw new AppError(
          409,
          'ADMIN_DELIVERY_REGISTRATION_INACTIVE',
          'Delivery device registration is not active',
        );
      }

      const now = new Date();
      const [updated] = await tx
        .update(pushDeliveryOutbox)
        .set({
          status: 'pending',
          claimToken: null,
          claimLeaseExpiresAt: null,
          providerMessageId: null,
          deliveredAt: null,
          terminalAt: null,
          nextAttemptAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(pushDeliveryOutbox.id, job.id),
            inArray(pushDeliveryOutbox.status, ['retryable', 'terminal']),
          ),
        )
        .returning();
      if (!updated) {
        throw new AppError(
          409,
          'ADMIN_DELIVERY_JOB_STALE',
          'Delivery job changed before retry could be scheduled',
        );
      }

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'delivery.job.retry',
        targetType: 'push_delivery_job',
        targetId: job.id,
        requestId: input.requestId,
        metadata: {
          previousStatus: job.status,
          attemptCount: job.attemptCount,
          lastErrorCode: job.lastErrorCode,
        },
      });

      return { ok: true as const, jobId: job.id };
    });
  }

  async invalidateRegistration(input: {
    actor: AdminPrincipal;
    requestId: string;
    jobId: string;
  }) {
    return this.db.transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(pushDeliveryOutbox)
        .where(eq(pushDeliveryOutbox.id, input.jobId))
        .limit(1);
      if (!job) {
        throw new AppError(
          404,
          'ADMIN_DELIVERY_JOB_NOT_FOUND',
          'Delivery job not found',
        );
      }
      if (job.status === 'delivered') {
        throw new AppError(
          409,
          'ADMIN_DELIVERY_DELIVERED_JOB_IMMUTABLE',
          'A delivered job cannot be used to invalidate a device registration',
        );
      }
      if (job.status === 'claimed') {
        throw new AppError(
          409,
          'ADMIN_DELIVERY_JOB_IN_FLIGHT',
          'An in-flight delivery claim cannot be invalidated manually',
        );
      }

      const invalidated = await createPushDeviceRegistrationStore(
        tx,
      ).invalidate(job.userId, job.deviceId);
      const now = new Date();
      if (job.status !== 'terminal') {
        const rows = await tx
          .update(pushDeliveryOutbox)
          .set({
            status: 'terminal',
            claimToken: null,
            claimLeaseExpiresAt: null,
            providerMessageId: null,
            lastErrorCode: 'admin_invalidated_registration',
            deliveredAt: null,
            terminalAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(pushDeliveryOutbox.id, job.id),
              inArray(pushDeliveryOutbox.status, ['pending', 'retryable']),
            ),
          )
          .returning({ id: pushDeliveryOutbox.id });
        if (rows.length === 0) {
          throw new AppError(
            409,
            'ADMIN_DELIVERY_JOB_STALE',
            'Delivery job changed before registration invalidation completed',
          );
        }
      }

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'delivery.registration.invalidate',
        targetType: 'push_delivery_job',
        targetId: job.id,
        requestId: input.requestId,
        metadata: {
          previousStatus: job.status,
          registrationInvalidated: invalidated,
        },
      });

      return {
        ok: true as const,
        jobId: job.id,
        registrationInvalidated: invalidated,
      };
    });
  }
}
