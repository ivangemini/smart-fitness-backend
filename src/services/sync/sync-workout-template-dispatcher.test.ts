import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyDispatchedSyncEntityOperation,
  validateDispatchedSyncEntityOperation,
} from './sync-operation-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const templateId = '33333333-3333-4333-8333-333333333333';
const appliedAt = new Date('2026-07-23T12:00:00.000Z');

const makeOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'workouts',
  entityId: templateId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'queue:workouts:template:create',
  payload: {
    schemaVersion: 1,
    id: templateId,
    title: 'AI Strength Strategy',
    description: 'Confirmed guarded strategy',
    duration: '50 min',
    exercises: [
      {
        id: 'bench-press',
        name: 'Bench Press',
        muscleGroup: 'Chest',
        isCustom: false,
        createdAt: '2026-07-23T10:00:00.000Z',
      },
    ],
    isCustom: true,
    createdAt: '2026-07-23T10:00:00.000Z',
    updatedAt: '2026-07-23T11:00:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const upsert = vi.fn(async () => ({ id: templateId, userId }));
  const softDelete = vi.fn(async () => ({ id: templateId, userId }));
  const repositories = {
    workoutTemplates: {
      getById: vi.fn(async () => null),
      upsert,
      softDelete,
    },
  } as unknown as RepositoryLayer;
  return { repositories, upsert, softDelete };
};

describe('workout template sync dispatcher', () => {
  it('materializes a validated mobile workout snapshot', async () => {
    const { repositories, upsert } = makeRepositories();

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      12,
      makeOperation(),
      appliedAt,
    );

    expect(upsert).toHaveBeenCalledWith({
      id: templateId,
      userId,
      title: 'AI Strength Strategy',
      description: 'Confirmed guarded strategy',
      snapshot: {
        schemaVersion: 1,
        duration: '50 min',
        exercises: [
          {
            id: 'bench-press',
            name: 'Bench Press',
            muscleGroup: 'Chest',
            isCustom: false,
            createdAt: '2026-07-23T10:00:00.000Z',
          },
        ],
        isCustom: true,
      },
      deviceId,
      revision: 12,
      createdAt: new Date('2026-07-23T10:00:00.000Z'),
      updatedAt: new Date('2026-07-23T11:00:00.000Z'),
    });
  });

  it('rejects duplicate exercises, invalid dates and unsupported versions', () => {
    const basePayload = makeOperation().payload ?? {};
    const exercise = (basePayload.exercises as unknown[])[0];

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: { ...basePayload, exercises: [exercise, exercise] },
        }),
      ),
    ).toThrow('Workout template exercise ids must be unique');

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({ payload: { ...basePayload, createdAt: 'not-a-date' } }),
      ),
    ).toThrow('Invalid createdAt');

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({ payload: { ...basePayload, schemaVersion: 2 } }),
      ),
    ).toThrow();
  });

  it('soft-deletes and enforces ownership', async () => {
    const { repositories, softDelete } = makeRepositories();
    const deletion = makeOperation({ operationType: 'delete' });
    delete deletion.payload;

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      13,
      deletion,
      appliedAt,
    );
    expect(softDelete).toHaveBeenCalledWith({
      id: templateId,
      userId,
      deviceId,
      revision: 13,
      deletedAt: appliedAt,
    });

    repositories.workoutTemplates.getById = vi.fn(
      async () =>
        ({
          id: templateId,
          userId: '99999999-9999-4999-8999-999999999999',
        }) as never,
    );
    await expect(
      applyDispatchedSyncEntityOperation(
        repositories,
        userId,
        deviceId,
        14,
        makeOperation(),
        appliedAt,
      ),
    ).rejects.toThrow('Entity does not belong to the authenticated user');
  });
});
