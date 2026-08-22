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

const makeOperation = (
  payload: Record<string, unknown>,
): SyncOperationInput => ({
  entityType: 'workoutSessions',
  entityId: sessionId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'phase21:set-semantics:v2',
  payload,
});

const makePayload = (setOverrides: Record<string, unknown> = {}) => ({
  schemaVersion: 2,
  id: sessionId,
  workoutId: 'push',
  workoutTitle: 'Push',
  startedAt: '2026-08-22T08:00:00.000Z',
  finishedAt: '2026-08-22T09:00:00.000Z',
  sets: [
    {
      id: setId,
      exerciseId: 'bench',
      exerciseName: 'Bench Press',
      weight: 40,
      reps: 10,
      completed: true,
      setType: 'warmup',
      supersetId: 'pair-a',
      ...setOverrides,
    },
  ],
  updatedAt: '2026-08-22T09:01:00.000Z',
});

describe('workout set semantics sync v2', () => {
  it('validates and materializes setType and supersetId without losing them', async () => {
    const upsert = vi.fn(async () => ({ id: sessionId, userId }));
    const repositories = {
      workoutSessions: {
        getById: vi.fn(async () => null),
        upsert,
        softDelete: vi.fn(),
      },
    } as unknown as RepositoryLayer;
    const operation = makeOperation(makePayload());

    validateSyncEntityOperation(operation);
    await applySyncEntityOperation(
      repositories,
      userId,
      deviceId,
      1,
      operation,
      new Date('2026-08-22T09:01:00.000Z'),
    );

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionData: expect.objectContaining({
          schemaVersion: 2,
          sets: [
            expect.objectContaining({
              setType: 'warmup',
              supersetId: 'pair-a',
            }),
          ],
        }),
      }),
    );
  });

  it('keeps the released schema v1 contract valid', () => {
    expect(() =>
      validateSyncEntityOperation(
        makeOperation({
          ...makePayload(),
          schemaVersion: 1,
          sets: [
            {
              id: setId,
              exerciseId: 'bench',
              exerciseName: 'Bench Press',
              weight: 80,
              reps: 8,
              completed: true,
              actualRpe: 8,
            },
          ],
        }),
      ),
    ).not.toThrow();
  });

  it('fails closed when schema v1 carries v2 set semantics', () => {
    expect(() =>
      validateSyncEntityOperation(
        makeOperation({
          ...makePayload(),
          schemaVersion: 1,
        }),
      ),
    ).toThrow();
  });

  it('fails closed on an unknown semantic set type', () => {
    expect(() =>
      validateSyncEntityOperation(
        makeOperation(makePayload({ setType: 'mystery' })),
      ),
    ).toThrow();
  });
});
