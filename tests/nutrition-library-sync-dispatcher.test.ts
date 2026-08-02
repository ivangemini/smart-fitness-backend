import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../src/lib/sync.js';
import type { RepositoryLayer } from '../src/repositories/index.js';
import {
  applyNutritionLibraryOperation,
  isNutritionLibraryEntity,
  validateNutritionLibraryOperation,
} from '../src/services/sync/sync-nutrition-library-dispatcher.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DEVICE_ID = '22222222-2222-4222-8222-222222222222';
const LIBRARY_ID = 'fatsecret:provider-1';
const SAVED_AT = '2026-07-25T10:00:00.000Z';
const UPDATED_AT = '2026-07-25T11:00:00.000Z';

const payload = {
  schemaVersion: 1,
  libraryId: LIBRARY_ID,
  kind: 'provider-favorite',
  name: 'Greek yogurt',
  brandName: 'Example',
  calories: 120,
  protein: 18,
  carbs: 8,
  fats: 2,
  servingSize: 100,
  servingUnit: 'g',
  quantity: '1',
  source: 'fatsecret',
  externalId: 'provider-1',
  attribution: {
    provider: 'fatsecret',
    text: 'Food data provided by FatSecret',
  },
  savedAt: SAVED_AT,
  updatedAt: UPDATED_AT,
  revision: 2,
} as const;

const operation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'nutritionLibraryItems',
  entityId: LIBRARY_ID,
  operationType: 'upsert',
  baseRevision: 1,
  idempotencyKey: 'nutrition-library-operation-1',
  payload: { ...payload },
  ...overrides,
});

const repositories = () => {
  const upsert = vi.fn(async () => undefined);
  const softDelete = vi.fn(async () => undefined);
  return {
    layer: {
      nutritionLibraryItems: { upsert, softDelete },
    } as unknown as RepositoryLayer,
    softDelete,
    upsert,
  };
};

describe('Nutrition library sync dispatcher', () => {
  it('recognizes camelCase and snake_case entities only', () => {
    expect(isNutritionLibraryEntity('nutritionLibraryItems')).toBe(true);
    expect(isNutritionLibraryEntity('nutrition_library_items')).toBe(true);
    expect(isNutritionLibraryEntity('foodEntries')).toBe(false);
  });

  it('applies a normalized ownership-scoped upsert', async () => {
    const repo = repositories();
    const appliedAt = new Date('2026-07-25T12:00:00.000Z');

    await applyNutritionLibraryOperation(
      repo.layer,
      USER_ID,
      DEVICE_ID,
      3,
      operation(),
      appliedAt,
    );

    expect(repo.upsert).toHaveBeenCalledOnce();
    expect(repo.upsert).toHaveBeenCalledWith({
      userId: USER_ID,
      libraryId: LIBRARY_ID,
      kind: 'provider-favorite',
      name: 'Greek yogurt',
      snapshot: payload,
      deviceId: DEVICE_ID,
      revision: 3,
      createdAt: new Date(SAVED_AT),
      updatedAt: new Date(UPDATED_AT),
    });
    expect(repo.softDelete).not.toHaveBeenCalled();
  });

  it('applies a tombstone without requiring an upsert payload', async () => {
    const repo = repositories();
    const deletedAt = new Date('2026-07-25T12:00:00.000Z');

    await applyNutritionLibraryOperation(
      repo.layer,
      USER_ID,
      DEVICE_ID,
      4,
      operation({ operationType: 'delete', payload: undefined }),
      deletedAt,
    );

    expect(repo.softDelete).toHaveBeenCalledWith({
      userId: USER_ID,
      libraryId: LIBRARY_ID,
      deviceId: DEVICE_ID,
      revision: 4,
      deletedAt,
    });
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  it('rejects a payload whose stable library ID differs from the entity ID', () => {
    expect(() =>
      validateNutritionLibraryOperation(
        operation({
          payload: { ...payload, libraryId: 'fatsecret:other' },
        }),
      ),
    ).toThrow('Payload libraryId does not match entityId');
  });

  it('fails closed on malformed nutrition snapshots', () => {
    expect(() =>
      validateNutritionLibraryOperation(
        operation({ payload: { ...payload, calories: -1 } }),
      ),
    ).toThrow();
    expect(() =>
      validateNutritionLibraryOperation(
        operation({ payload: { ...payload, unknownField: 'not-allowed' } }),
      ),
    ).toThrow();
  });

  it('rejects empty and oversized entity IDs for both upserts and deletes', () => {
    expect(() =>
      validateNutritionLibraryOperation(operation({ entityId: '   ' })),
    ).toThrow('Invalid Nutrition library entityId');
    expect(() =>
      validateNutritionLibraryOperation(
        operation({
          entityId: 'x'.repeat(513),
          operationType: 'delete',
          payload: undefined,
        }),
      ),
    ).toThrow('Invalid Nutrition library entityId');
  });

  it('passes identical replay inputs to the repository deterministically', async () => {
    const repo = repositories();
    const appliedAt = new Date('2026-07-25T12:00:00.000Z');
    const replay = operation();

    await applyNutritionLibraryOperation(
      repo.layer,
      USER_ID,
      DEVICE_ID,
      3,
      replay,
      appliedAt,
    );
    await applyNutritionLibraryOperation(
      repo.layer,
      USER_ID,
      DEVICE_ID,
      3,
      replay,
      appliedAt,
    );

    expect(repo.upsert).toHaveBeenCalledTimes(2);
    expect(repo.upsert.mock.calls[0]).toEqual(repo.upsert.mock.calls[1]);
  });
});
