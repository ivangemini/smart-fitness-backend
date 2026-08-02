import { describe, expect, it, vi } from 'vitest';

import type { RepositoryLayer } from '../../repositories/index.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import {
  applySyncEntityOperation,
  validateSyncEntityOperation,
} from './sync-entity-applier.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const setId = '44444444-4444-4444-8444-444444444444';
const appliedAt = new Date('2026-07-22T12:00:00.000Z');

const makeWorkoutOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'workoutSessions',
  entityId: sessionId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'queue:workoutSessions:session:create:unique',
  payload: {
    schemaVersion: 1,
    id: sessionId,
    workoutId: 'empty-workout',
    workoutTitle: 'Evening session',
    startedAt: '2026-07-22T10:00:00.000Z',
    finishedAt: '2026-07-22T11:15:00.000Z',
    sets: [
      {
        id: setId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        weight: 80,
        reps: 8,
        completed: true,
        targetRpe: 8,
        actualRpe: 8.5,
      },
    ],
    notes: 'Good session',
    updatedAt: '2026-07-22T11:15:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const upsertWorkoutSession = vi.fn(async () => ({ id: sessionId, userId }));
  const softDeleteWorkoutSession = vi.fn(async () => ({
    id: sessionId,
    userId,
  }));

  const repositories = {
    workoutSessions: {
      getById: vi.fn(async () => null),
      upsert: upsertWorkoutSession,
      softDelete: softDeleteWorkoutSession,
    },
    weightHistory: {
      getById: vi.fn(async () => null),
      upsert: vi.fn(),
      softDelete: vi.fn(),
    },
  } as unknown as RepositoryLayer;

  return { repositories, upsertWorkoutSession, softDeleteWorkoutSession };
};

describe('workout session sync entity applier', () => {
  it('materializes a completed session with structured sets and RPE', async () => {
    const { repositories, upsertWorkoutSession } = makeRepositories();
    const operation = makeWorkoutOperation();

    await applySyncEntityOperation(
      repositories,
      userId,
      deviceId,
      7,
      operation,
      appliedAt,
    );

    expect(upsertWorkoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sessionId,
        userId,
        durationMinutes: 75,
        status: 'completed',
        notes: 'Good session',
        revision: 7,
        sessionData: {
          schemaVersion: 1,
          workoutId: 'empty-workout',
          workoutTitle: 'Evening session',
          sets: [
            expect.objectContaining({
              id: setId,
              exerciseId: 'bench-press',
              weight: 80,
              reps: 8,
              actualRpe: 8.5,
            }),
          ],
        },
      }),
    );
  });

  it('rejects a session ending before it started', () => {
    const operation = makeWorkoutOperation({
      payload: {
        ...(makeWorkoutOperation().payload ?? {}),
        finishedAt: '2026-07-22T09:59:59.000Z',
      },
    });

    expect(() => validateSyncEntityOperation(operation)).toThrow(
      'finishedAt must not be before startedAt',
    );
  });

  it('rejects unsupported workout session schema versions', () => {
    const operation = makeWorkoutOperation({
      payload: {
        ...(makeWorkoutOperation().payload ?? {}),
        schemaVersion: 2,
      },
    });

    expect(() => validateSyncEntityOperation(operation)).toThrow();
  });

  it('soft-deletes a workout session without requiring an upsert payload', async () => {
    const { repositories, softDeleteWorkoutSession, upsertWorkoutSession } =
      makeRepositories();
    const operation = makeWorkoutOperation({ operationType: 'delete' });
    delete operation.payload;

    await applySyncEntityOperation(
      repositories,
      userId,
      deviceId,
      8,
      operation,
      appliedAt,
    );

    expect(softDeleteWorkoutSession).toHaveBeenCalledWith({
      id: sessionId,
      userId,
      deviceId,
      revision: 8,
      deletedAt: appliedAt,
    });
    expect(upsertWorkoutSession).not.toHaveBeenCalled();
  });
});
