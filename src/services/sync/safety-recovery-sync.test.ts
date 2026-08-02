import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applySafetyRecoveryOperation,
  validateSafetyRecoveryOperation,
} from './safety-recovery-sync.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const limitationId = '33333333-3333-4333-8333-333333333333';
const checkInId = '44444444-4444-4444-8444-444444444444';
const appliedAt = new Date('2026-07-23T12:00:00.000Z');

const limitationOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'userLimitations',
  entityId: limitationId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'limitation:create:1',
  payload: {
    schemaVersion: 1,
    id: limitationId,
    kind: 'pain',
    bodyRegion: 'shoulder',
    side: 'right',
    severity: 'moderate',
    status: 'active',
    trainingImpact: 'avoid_movement',
    movementPatterns: ['overhead', 'vertical_push', 'overhead'],
    onsetDate: '2026-07-20',
    resolvedDate: null,
    notes: 'Self-reported discomfort with overhead movement.',
    createdAt: '2026-07-20T08:00:00.000Z',
    updatedAt: '2026-07-23T08:00:00.000Z',
  },
  ...overrides,
});

const recoveryOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'recovery_check_ins',
  entityId: checkInId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'recovery:create:1',
  payload: {
    schemaVersion: 1,
    id: checkInId,
    recordedAt: '2026-07-23T07:30:00.000Z',
    sleepDurationHours: 6.5,
    sleepQuality: 3,
    fatigue: 4,
    soreness: 2,
    stress: 3,
    painInterference: 1,
    readiness: 3,
    notes: 'Self-reported morning check-in.',
    createdAt: '2026-07-23T07:30:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const limitationUpsert = vi.fn(async () => ({ id: limitationId, userId }));
  const limitationDelete = vi.fn(async () => ({ id: limitationId, userId }));
  const recoveryUpsert = vi.fn(async () => ({ id: checkInId, userId }));
  const recoveryDelete = vi.fn(async () => ({ id: checkInId, userId }));
  const repositories = {
    userLimitations: {
      getById: vi.fn(async () => null),
      upsert: limitationUpsert,
      softDelete: limitationDelete,
    },
    recoveryCheckIns: {
      getById: vi.fn(async () => null),
      upsert: recoveryUpsert,
      softDelete: recoveryDelete,
    },
  } as unknown as RepositoryLayer;
  return {
    repositories,
    limitationUpsert,
    limitationDelete,
    recoveryUpsert,
    recoveryDelete,
  };
};

describe('safety recovery sync', () => {
  it('normalizes and materializes a self-reported limitation', async () => {
    const harness = makeRepositories();

    await applySafetyRecoveryOperation(
      harness.repositories,
      userId,
      deviceId,
      7,
      limitationOperation(),
      appliedAt,
    );

    expect(harness.limitationUpsert).toHaveBeenCalledWith({
      id: limitationId,
      userId,
      kind: 'pain',
      bodyRegion: 'shoulder',
      side: 'right',
      severity: 'moderate',
      status: 'active',
      trainingImpact: 'avoid_movement',
      movementPatterns: ['overhead', 'vertical_push'],
      onsetDate: new Date('2026-07-20T00:00:00.000Z'),
      resolvedDate: null,
      notes: 'Self-reported discomfort with overhead movement.',
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-20T08:00:00.000Z'),
      updatedAt: new Date('2026-07-23T08:00:00.000Z'),
    });
  });

  it('materializes a typed recovery check-in', async () => {
    const harness = makeRepositories();

    await applySafetyRecoveryOperation(
      harness.repositories,
      userId,
      deviceId,
      8,
      recoveryOperation(),
      appliedAt,
    );

    expect(harness.recoveryUpsert).toHaveBeenCalledWith({
      id: checkInId,
      userId,
      recordedAt: new Date('2026-07-23T07:30:00.000Z'),
      sleepDurationHours: 6.5,
      sleepQuality: 3,
      fatigue: 4,
      soreness: 2,
      stress: 3,
      painInterference: 1,
      readiness: 3,
      notes: 'Self-reported morning check-in.',
      deviceId,
      revision: 8,
      createdAt: new Date('2026-07-23T07:30:00.000Z'),
      updatedAt: new Date('2026-07-23T07:30:00.000Z'),
    });
  });

  it('rejects inconsistent limitation and empty recovery payloads', () => {
    const limitation = limitationOperation();
    expect(() =>
      validateSafetyRecoveryOperation({
        ...limitation,
        payload: {
          ...limitation.payload,
          status: 'resolved',
          resolvedDate: null,
        },
      }),
    ).toThrow();

    const recovery = recoveryOperation();
    expect(() =>
      validateSafetyRecoveryOperation({
        ...recovery,
        payload: {
          ...recovery.payload,
          sleepDurationHours: null,
          sleepQuality: null,
          fatigue: null,
          soreness: null,
          stress: null,
          painInterference: null,
          readiness: null,
        },
      }),
    ).toThrow('Recovery check-in requires at least one recovery signal');
  });

  it('soft-deletes both entity types', async () => {
    const harness = makeRepositories();
    const limitationDeleteOperation = limitationOperation({
      operationType: 'delete',
    });
    delete limitationDeleteOperation.payload;
    const recoveryDeleteOperation = recoveryOperation({
      operationType: 'delete',
    });
    delete recoveryDeleteOperation.payload;

    await applySafetyRecoveryOperation(
      harness.repositories,
      userId,
      deviceId,
      9,
      limitationDeleteOperation,
      appliedAt,
    );
    await applySafetyRecoveryOperation(
      harness.repositories,
      userId,
      deviceId,
      10,
      recoveryDeleteOperation,
      appliedAt,
    );

    expect(harness.limitationDelete).toHaveBeenCalledWith({
      id: limitationId,
      userId,
      deviceId,
      revision: 9,
      deletedAt: appliedAt,
    });
    expect(harness.recoveryDelete).toHaveBeenCalledWith({
      id: checkInId,
      userId,
      deviceId,
      revision: 10,
      deletedAt: appliedAt,
    });
  });

  it('enforces entity ownership before update', async () => {
    const harness = makeRepositories();
    harness.repositories.userLimitations.getById = vi.fn(
      async () =>
        ({
          id: limitationId,
          userId: '99999999-9999-4999-8999-999999999999',
        }) as never,
    );

    await expect(
      applySafetyRecoveryOperation(
        harness.repositories,
        userId,
        deviceId,
        11,
        limitationOperation(),
        appliedAt,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });
    expect(harness.limitationUpsert).not.toHaveBeenCalled();
  });
});
