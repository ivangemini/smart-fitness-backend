import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyDispatchedSyncEntityOperation,
  validateDispatchedSyncEntityOperation,
} from './sync-operation-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const targetId = '33333333-3333-4333-8333-333333333333';
const appliedAt = new Date('2026-07-22T12:00:00.000Z');

const makeOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'nutritionTargets',
  entityId: targetId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'queue:nutritionTargets:active:create',
  payload: {
    schemaVersion: 1,
    id: targetId,
    calories: 2400,
    protein: 180,
    carbs: 280,
    fats: 70,
    fiber: 30,
    waterMl: 3000,
    effectiveFrom: '2026-07-22T00:00:00.000Z',
    createdAt: '2026-07-22T10:00:00.000Z',
    updatedAt: '2026-07-22T11:00:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const upsert = vi.fn(async () => ({ id: targetId, userId }));
  const softDelete = vi.fn(async () => ({ id: targetId, userId }));
  const repositories = {
    nutritionTargets: {
      getById: vi.fn(async () => null),
      upsert,
      softDelete,
    },
  } as unknown as RepositoryLayer;

  return { repositories, upsert, softDelete };
};

describe('nutrition target sync dispatcher', () => {
  it('materializes validated active targets', async () => {
    const { repositories, upsert } = makeRepositories();

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      7,
      makeOperation(),
      appliedAt,
    );

    expect(upsert).toHaveBeenCalledWith({
      id: targetId,
      userId,
      effectiveFrom: new Date('2026-07-22T00:00:00.000Z'),
      effectiveTo: null,
      calories: 2400,
      proteinGrams: 180,
      carbsGrams: 280,
      fatGrams: 70,
      fiberGrams: 30,
      waterMl: 3000,
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-22T10:00:00.000Z'),
      updatedAt: new Date('2026-07-22T11:00:00.000Z'),
    });
  });

  it('rejects unsupported schema versions and nonpositive calories', () => {
    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: { ...(makeOperation().payload ?? {}), schemaVersion: 2 },
        }),
      ),
    ).toThrow();

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: { ...(makeOperation().payload ?? {}), calories: 0 },
        }),
      ),
    ).toThrow();
  });

  it('soft-deletes without requiring an upsert payload', async () => {
    const { repositories, softDelete, upsert } = makeRepositories();
    const operation = makeOperation({ operationType: 'delete' });
    delete operation.payload;

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      8,
      operation,
      appliedAt,
    );

    expect(softDelete).toHaveBeenCalledWith({
      id: targetId,
      userId,
      deviceId,
      revision: 8,
      deletedAt: appliedAt,
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('rejects cross-user ownership', async () => {
    const { repositories } = makeRepositories();
    repositories.nutritionTargets.getById = vi.fn(
      async () =>
        ({
          id: targetId,
          userId: '99999999-9999-4999-8999-999999999999',
        }) as never,
    );

    await expect(
      applyDispatchedSyncEntityOperation(
        repositories,
        userId,
        deviceId,
        9,
        makeOperation(),
        appliedAt,
      ),
    ).rejects.toThrow('Entity does not belong to the authenticated user');
  });
});
