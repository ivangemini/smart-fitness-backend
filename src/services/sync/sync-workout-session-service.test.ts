import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';

const { createRepositoryLayerMock } = vi.hoisted(() => ({
  createRepositoryLayerMock: vi.fn(),
}));

vi.mock('../../repositories/index.js', () => ({
  createRepositoryLayer: createRepositoryLayerMock,
}));

import { createSyncService } from './sync-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const setId = '44444444-4444-4444-8444-444444444444';
const idempotencyKey = 'queue:workoutSessions:session:create:unique';
const now = new Date('2026-07-22T12:00:00.000Z');

const payload = {
  schemaVersion: 1,
  id: sessionId,
  workoutId: 'empty-workout',
  workoutTitle: 'Evening session',
  startedAt: '2026-07-22T10:00:00.000Z',
  finishedAt: '2026-07-22T11:00:00.000Z',
  sets: [
    {
      id: setId,
      exerciseId: 'bench-press',
      exerciseName: 'Bench Press',
      weight: 80,
      reps: 8,
      completed: true,
      actualRpe: 8.5,
    },
  ],
  updatedAt: '2026-07-22T11:00:00.000Z',
};

const input = {
  deviceId,
  clientRevision: 0,
  operations: [
    {
      entityType: 'workoutSessions',
      entityId: sessionId,
      operationType: 'upsert' as const,
      baseRevision: 0,
      idempotencyKey,
      payload,
    },
  ],
};

const makeOperationRow = (
  status: 'applied' | 'conflict',
  revision: number,
) => ({
  id: '55555555-5555-4555-8555-555555555555',
  userId,
  deviceId,
  entityType: 'workoutSessions',
  entityId: sessionId,
  operationType: 'upsert',
  status,
  baseRevision: 0n,
  revision: BigInt(revision),
  payload,
  error: status === 'conflict' ? { code: 'SYNC_REVISION_MISMATCH' } : null,
  idempotencyKey,
  appliedAt: status === 'applied' ? now : null,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: null,
});

const installLayer = (latestEntityRevision: number) => {
  const upsertWorkoutSession = vi.fn(async () => ({ id: sessionId, userId }));
  const createOperation = vi.fn(
    async (operation: { status: 'applied' | 'conflict'; revision: number }) =>
      makeOperationRow(operation.status, operation.revision),
  );
  const createConflict = vi.fn(async () => ({
    id: '66666666-6666-4666-8666-666666666666',
    userId,
    deviceId,
    entityType: 'workoutSessions',
    entityId: sessionId,
    conflictType: 'revision_mismatch',
    status: 'pending',
    baseRevision: 0n,
    localRevision: 0n,
    remoteRevision: BigInt(latestEntityRevision),
    localPayload: payload,
    remotePayload: payload,
    resolvedPayload: null,
    resolutionStrategy: 'server_wins',
    reason: 'Entity base revision does not match the latest server revision',
    detectedAt: now,
    resolvedAt: null,
    revision: 11n,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    updatedBy: null,
  }));

  const layer: Record<string, unknown> = {
    devices: {
      getById: vi.fn(async () => ({ id: deviceId, userId })),
    },
    sync: {
      getServerRevision: vi.fn(async () => 10n),
      findOperationByIdempotencyKey: vi.fn(async () => null),
      getLatestAppliedOperationForEntity: vi.fn(async () =>
        latestEntityRevision === 0
          ? null
          : makeOperationRow('applied', latestEntityRevision),
      ),
      createOperation,
      createConflict,
    },
    workoutSessions: {
      getById: vi.fn(async () => null),
      upsert: upsertWorkoutSession,
      softDelete: vi.fn(),
    },
    weightHistory: {
      getById: vi.fn(async () => null),
      upsert: vi.fn(),
      softDelete: vi.fn(),
    },
  };

  layer.runInTransaction = vi.fn(
    async (operation: (repositories: unknown) => unknown) => operation(layer),
  );
  createRepositoryLayerMock.mockReturnValue(layer);

  return { upsertWorkoutSession, createOperation, createConflict };
};

describe('workout session sync service', () => {
  beforeEach(() => {
    createRepositoryLayerMock.mockReset();
  });

  it('materializes and logs a new workout session in the transaction path', async () => {
    const { upsertWorkoutSession, createOperation, createConflict } =
      installLayer(0);
    const service = createSyncService({} as Database);

    const result = await service.push(userId, input);

    expect(upsertWorkoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sessionId,
        revision: 11,
        durationMinutes: 60,
      }),
    );
    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'workoutSessions',
        status: 'applied',
      }),
    );
    expect(createConflict).not.toHaveBeenCalled();
    expect(result.appliedOperations[0]?.status).toBe('applied');
  });

  it('records a conflict without materializing a stale workout session', async () => {
    const { upsertWorkoutSession, createOperation, createConflict } =
      installLayer(8);
    const service = createSyncService({} as Database);

    const result = await service.push(userId, input);

    expect(upsertWorkoutSession).not.toHaveBeenCalled();
    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'conflict', baseRevision: 0 }),
    );
    expect(createConflict).toHaveBeenCalled();
    expect(result.conflicts).toHaveLength(1);
  });
});
