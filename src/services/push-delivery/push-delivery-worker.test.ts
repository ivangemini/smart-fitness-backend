import { describe, expect, it, vi } from 'vitest';

import type {
  PushDeliveryTransport,
  PushDeviceRegistration,
} from '../../modules/push-delivery/contracts.js';
import type {
  PushDeliveryClaim,
} from '../../repositories/push-delivery-outbox-repository.js';
import {
  PushDeliveryWorker,
  type PushDeliveryRegistrationStore,
  type PushDeliveryWorkerStore,
} from './push-delivery-worker.js';

const baseTime = new Date('2026-08-14T12:00:00.000Z');

const candidate = (
  overrides: Partial<PushDeliveryClaim> = {},
): PushDeliveryClaim => ({
  id: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  deviceId: 'device-1',
  idempotencyKey: 'notification-1',
  title: 'Workout update',
  body: 'Your friend reacted to your workout.',
  destination: '/social/notifications',
  status: 'pending',
  attemptCount: 0,
  nextAttemptAt: baseTime,
  claimToken: null,
  claimLeaseExpiresAt: null,
  providerMessageId: null,
  lastErrorCode: null,
  deliveredAt: null,
  terminalAt: null,
  createdAt: baseTime,
  updatedAt: baseTime,
  ...overrides,
});

const registration: PushDeviceRegistration = {
  userId: '00000000-0000-4000-8000-000000000002',
  deviceId: 'device-1',
  platform: 'ios',
  provider: 'apns',
  token: 'apns-token-1234567890',
};

const makeStore = (
  job = candidate(),
): { store: PushDeliveryWorkerStore; claimed: PushDeliveryClaim } => {
  const claimed = candidate({ ...job, status: 'claimed', attemptCount: 1 });
  return {
    claimed,
    store: {
      listClaimable: vi.fn(async () => [job]),
      claim: vi.fn(async () => claimed),
      markDelivered: vi.fn(async () => true),
      markRetryable: vi.fn(async () => true),
      markTerminal: vi.fn(async () => true),
      resolveInvalidToken: vi.fn(async () => 'invalidated'),
    },
  };
};

const makeRegistrations = (
  value: PushDeviceRegistration | null = registration,
): PushDeliveryRegistrationStore => ({
  getActiveForDevice: vi.fn(async () => value),
});

const makeTransport = (
  send: PushDeliveryTransport['send'],
): PushDeliveryTransport => ({
  provider: 'apns',
  send,
});

const makeWorker = (
  store: PushDeliveryWorkerStore,
  registrations: PushDeliveryRegistrationStore,
  transport?: PushDeliveryTransport,
) =>
  new PushDeliveryWorker(
    store,
    registrations,
    new Map(transport ? [['apns', transport]] : []),
    { now: () => baseTime, leaseMs: 60_000, sendTimeoutMs: 10_000 },
  );

describe('PushDeliveryWorker', () => {
  it('claims and completes a delivered job', async () => {
    const { store } = makeStore();
    const transport = makeTransport(
      vi.fn(async () => ({
        status: 'delivered' as const,
        providerMessageId: 'provider-1',
      })),
    );

    const result = await makeWorker(
      store,
      makeRegistrations(),
      transport,
    ).runOnce();

    expect(result).toEqual({
      candidates: 1,
      claimed: 1,
      finalized: 1,
      stale: 0,
    });
    expect(store.markDelivered).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: candidate().id,
        providerMessageId: 'provider-1',
      }),
    );
  });

  it('uses the bounded retry policy for transient provider failures', async () => {
    const { store } = makeStore();
    const transport = makeTransport(
      vi.fn(async () => ({
        status: 'retryable_failure' as const,
        code: 'APNS Service Unavailable',
      })),
    );

    await makeWorker(store, makeRegistrations(), transport).runOnce();

    expect(store.markRetryable).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'apns_service_unavailable',
        nextAttemptAt: new Date(baseTime.getTime() + 30_000),
      }),
    );
  });

  it('delegates invalid-token cleanup with the exact attempted registration', async () => {
    const { store } = makeStore();
    const transport = makeTransport(
      vi.fn(async () => ({
        status: 'invalid_token' as const,
        code: 'apns_unregistered',
      })),
    );

    await makeWorker(store, makeRegistrations(), transport).runOnce();

    expect(store.resolveInvalidToken).toHaveBeenCalledWith(
      expect.objectContaining({
        registration,
        errorCode: 'apns_unregistered',
      }),
    );
  });

  it('terminalizes a job when the active registration is gone', async () => {
    const { store } = makeStore();

    await makeWorker(store, makeRegistrations(null)).runOnce();

    expect(store.markTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'registration_missing' }),
    );
  });

  it('terminalizes a job when its provider transport is unavailable', async () => {
    const { store } = makeStore();

    await makeWorker(store, makeRegistrations()).runOnce();

    expect(store.markTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'provider_unavailable' }),
    );
  });

  it('converts thrown provider errors into retryable failures', async () => {
    const { store } = makeStore();
    const transport = makeTransport(
      vi.fn(async () => {
        throw new Error('provider secret detail');
      }),
    );

    await makeWorker(store, makeRegistrations(), transport).runOnce();

    expect(store.markRetryable).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'provider_error' }),
    );
  });

  it('does not send when another worker wins the claim', async () => {
    const { store } = makeStore();
    store.claim = vi.fn(async () => null);
    const send = vi.fn(async () => ({ status: 'delivered' as const }));

    const result = await makeWorker(
      store,
      makeRegistrations(),
      makeTransport(send),
    ).runOnce();

    expect(result).toEqual({
      candidates: 1,
      claimed: 0,
      finalized: 0,
      stale: 1,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send after the bounded attempt budget is exhausted', async () => {
    const exhausted = candidate({ status: 'claimed', attemptCount: 6 });
    const { store } = makeStore(exhausted);
    store.claim = vi.fn(async () => exhausted);
    const send = vi.fn(async () => ({ status: 'delivered' as const }));

    await makeWorker(
      store,
      makeRegistrations(),
      makeTransport(send),
    ).runOnce();

    expect(send).not.toHaveBeenCalled();
    expect(store.markTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'attempts_exhausted' }),
    );
  });
});
