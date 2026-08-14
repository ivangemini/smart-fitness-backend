import { randomUUID } from 'node:crypto';

import type {
  PushDeliveryMessage,
  PushDeliveryResult,
  PushDeliveryTransport,
  PushDeviceRegistration,
  PushProvider,
} from '../../modules/push-delivery/contracts.js';
import { decidePushRetry } from '../../modules/push-delivery/retry-policy.js';
import type { PushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import type {
  PushDeliveryClaim,
  PushDeliveryInvalidTokenResolution,
  PushDeliveryOutboxRepository,
} from '../../repositories/push-delivery-outbox-repository.js';

const DEFAULT_LEASE_MS = 60_000;
const MIN_LEASE_MS = 30_000;
const MAX_LEASE_MS = 5 * 60_000;
const DEFAULT_SEND_TIMEOUT_MS = 20_000;
const MIN_SEND_TIMEOUT_MS = 1_000;
const MAX_BATCH = 100;
const MAX_ATTEMPTS = 5;

export type PushDeliveryWorkerStore = Pick<
  PushDeliveryOutboxRepository,
  | 'listClaimable'
  | 'claim'
  | 'markDelivered'
  | 'markRetryable'
  | 'markTerminal'
  | 'resolveInvalidToken'
>;

export type PushDeliveryRegistrationStore = Pick<
  PushDeviceRegistrationStore,
  'getActiveForDevice'
>;

export type PushDeliveryWorkerOptions = {
  leaseMs?: number;
  sendTimeoutMs?: number;
  now?: () => Date;
};

export type PushDeliveryWorkerRunResult = {
  candidates: number;
  claimed: number;
  finalized: number;
  stale: number;
};

type FinalizeResult = 'finalized' | 'stale';

const normalizeErrorCode = (value: string, fallback: string): string => {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return normalized || fallback;
};

const toMessage = (job: PushDeliveryClaim): PushDeliveryMessage => ({
  idempotencyKey: job.idempotencyKey,
  userId: job.userId,
  title: job.title,
  body: job.body,
  ...(job.destination ? { destination: job.destination } : {}),
});

export class PushDeliveryWorker {
  private readonly leaseMs: number;
  private readonly sendTimeoutMs: number;
  private readonly now: () => Date;

  constructor(
    private readonly store: PushDeliveryWorkerStore,
    private readonly registrations: PushDeliveryRegistrationStore,
    private readonly transports: ReadonlyMap<
      PushProvider,
      PushDeliveryTransport
    >,
    options: PushDeliveryWorkerOptions = {},
  ) {
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    this.sendTimeoutMs = options.sendTimeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;
    this.now = options.now ?? (() => new Date());

    if (this.leaseMs < MIN_LEASE_MS || this.leaseMs > MAX_LEASE_MS) {
      throw new Error('invalid_push_delivery_worker_lease');
    }
    if (
      this.sendTimeoutMs < MIN_SEND_TIMEOUT_MS ||
      this.sendTimeoutMs >= this.leaseMs
    ) {
      throw new Error('invalid_push_delivery_worker_timeout');
    }
  }

  async runOnce(limit = 25): Promise<PushDeliveryWorkerRunResult> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      throw new Error('invalid_push_delivery_worker_batch_limit');
    }

    const candidates = await this.store.listClaimable(this.now(), limit);
    let claimedCount = 0;
    let finalized = 0;
    let stale = 0;

    for (const candidate of candidates) {
      const startedAt = this.now();
      const claimToken = randomUUID();
      const claimed = await this.store.claim({
        jobId: candidate.id,
        claimToken,
        now: startedAt,
        leaseExpiresAt: new Date(startedAt.getTime() + this.leaseMs),
      });
      if (!claimed) {
        stale += 1;
        continue;
      }
      claimedCount += 1;

      const result = await this.processClaim(claimed, claimToken);
      if (result === 'finalized') finalized += 1;
      else stale += 1;
    }

    return {
      candidates: candidates.length,
      claimed: claimedCount,
      finalized,
      stale,
    };
  }

  private async processClaim(
    job: PushDeliveryClaim,
    claimToken: string,
  ): Promise<FinalizeResult> {
    if (job.attemptCount > MAX_ATTEMPTS) {
      return this.markTerminal(job, claimToken, 'attempts_exhausted');
    }

    const registration = await this.registrations.getActiveForDevice(
      job.userId,
      job.deviceId,
    );
    if (!registration) {
      return this.markTerminal(job, claimToken, 'registration_missing');
    }

    const transport = this.transports.get(registration.provider);
    if (!transport || transport.provider !== registration.provider) {
      return this.markTerminal(job, claimToken, 'provider_unavailable');
    }

    const result = await this.send(transport, registration, toMessage(job));
    return this.finalizeProviderResult(job, claimToken, registration, result);
  }

  private async send(
    transport: PushDeliveryTransport,
    registration: PushDeviceRegistration,
    message: PushDeliveryMessage,
  ): Promise<PushDeliveryResult> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<PushDeliveryResult>((resolve) => {
        timeout = setTimeout(
          () =>
            resolve({
              status: 'retryable_failure',
              code: 'provider_timeout',
            }),
          this.sendTimeoutMs,
        );
      });
      return await Promise.race([
        transport.send(registration.token, message),
        timeoutPromise,
      ]);
    } catch {
      return { status: 'retryable_failure', code: 'provider_error' };
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private async finalizeProviderResult(
    job: PushDeliveryClaim,
    claimToken: string,
    registration: PushDeviceRegistration,
    result: PushDeliveryResult,
  ): Promise<FinalizeResult> {
    const decision = decidePushRetry(result, job.attemptCount);
    const now = this.now();

    if (decision.action === 'complete') {
      const finalized = await this.store.markDelivered({
        jobId: job.id,
        claimToken,
        ...(result.status === 'delivered' && result.providerMessageId
          ? { providerMessageId: result.providerMessageId }
          : {}),
        now,
      });
      return finalized ? 'finalized' : 'stale';
    }

    const errorCode =
      result.status === 'delivered'
        ? 'provider_failure'
        : normalizeErrorCode(result.code, 'provider_failure');

    if (decision.action === 'retry') {
      const finalized = await this.store.markRetryable({
        jobId: job.id,
        claimToken,
        errorCode,
        nextAttemptAt: new Date(now.getTime() + decision.delayMs),
        now,
      });
      return finalized ? 'finalized' : 'stale';
    }

    if (decision.action === 'invalidate_device') {
      const resolution: PushDeliveryInvalidTokenResolution =
        await this.store.resolveInvalidToken({
          jobId: job.id,
          claimToken,
          registration,
          errorCode,
          now,
        });
      return resolution === 'stale_claim' ? 'stale' : 'finalized';
    }

    return this.markTerminal(job, claimToken, errorCode);
  }

  private async markTerminal(
    job: PushDeliveryClaim,
    claimToken: string,
    errorCode: string,
  ): Promise<FinalizeResult> {
    const finalized = await this.store.markTerminal({
      jobId: job.id,
      claimToken,
      errorCode,
      now: this.now(),
    });
    return finalized ? 'finalized' : 'stale';
  }
}
