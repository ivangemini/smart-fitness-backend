import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applySyncEntityOperation,
  validateSyncEntityOperation,
} from './sync-entity-applier.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entryId = '33333333-3333-4333-8333-333333333333';
const appliedAt = new Date('2026-07-22T12:00:00.000Z');

const makeFoodOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'foodEntries',
  entityId: entryId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'queue:foodEntries:entry:create:unique',
  payload: {
    schemaVersion: 1,
    id: entryId,
    name: 'Greek yogurt',
    date: '2026-07-22',
    consumedAt: '2026-07-22T08:30:00.000Z',
    mealType: 'breakfast',
    brandName: 'Example',
    calories: 180,
    protein: 20,
    carbs: 12,
    fats: 6,
    source: 'manual',
    servingSize: 200,
    servingUnit: 'g',
    quantity: 200,
    createdAt: '2026-07-22T08:31:00.000Z',
    updatedAt: '2026-07-22T08:32:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const upsertFoodEntry = vi.fn(async () => ({ id: entryId, userId }));
  const softDeleteFoodEntry = vi.fn(async () => ({ id: entryId, userId }));
  const repositories = {
    foodEntries: {
      getById: vi.fn(async () => null),
      upsert: upsertFoodEntry,
      softDelete: softDeleteFoodEntry,
    },
    workoutSessions: {
      getById: vi.fn(async () => null),
      upsert: vi.fn(),
      softDelete: vi.fn(),
    },
    weightHistory: {
      getById: vi.fn(async () => null),
      upsert: vi.fn(),
      softDelete: vi.fn(),
    },
  } as unknown as RepositoryLayer;

  return { repositories, upsertFoodEntry, softDeleteFoodEntry };
};

describe('food entry sync entity applier', () => {
  it('materializes a validated food entry with macros and identity metadata', async () => {
    const { repositories, upsertFoodEntry } = makeRepositories();

    await applySyncEntityOperation(
      repositories,
      userId,
      deviceId,
      9,
      makeFoodOperation(),
      appliedAt,
    );

    expect(upsertFoodEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        id: entryId,
        userId,
        name: 'Greek yogurt',
        brandName: 'Example',
        source: 'manual',
        mealType: 'breakfast',
        quantity: 200,
        unit: 'g',
        calories: 180,
        proteinGrams: 20,
        carbsGrams: 12,
        fatGrams: 6,
        revision: 9,
        deviceId,
        entryData: { schemaVersion: 1 },
      }),
    );
  });

  it('rejects a date that does not match consumedAt', () => {
    const operation = makeFoodOperation({
      payload: {
        ...(makeFoodOperation().payload ?? {}),
        date: '2026-07-21',
      },
    });

    expect(() => validateSyncEntityOperation(operation)).toThrow(
      'Food entry date must match consumedAt',
    );
  });

  it('rejects negative macro values', () => {
    const operation = makeFoodOperation({
      payload: {
        ...(makeFoodOperation().payload ?? {}),
        protein: -1,
      },
    });

    expect(() => validateSyncEntityOperation(operation)).toThrow();
  });

  it('soft-deletes food entries without requiring an upsert payload', async () => {
    const { repositories, softDeleteFoodEntry, upsertFoodEntry } =
      makeRepositories();
    const operation = makeFoodOperation({ operationType: 'delete' });
    delete operation.payload;

    await applySyncEntityOperation(
      repositories,
      userId,
      deviceId,
      10,
      operation,
      appliedAt,
    );

    expect(softDeleteFoodEntry).toHaveBeenCalledWith({
      id: entryId,
      userId,
      deviceId,
      revision: 10,
      deletedAt: appliedAt,
    });
    expect(upsertFoodEntry).not.toHaveBeenCalled();
  });
});
