import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyMealTemplateOperation,
  isMealTemplateEntity,
  validateMealTemplateOperation,
} from './sync-meal-template-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';
const itemId = '44444444-4444-4444-8444-444444444444';

const operation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'mealTemplates',
  entityId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'meal-template-sync-1',
  payload: {
    schemaVersion: 1,
    id: entityId,
    name: 'High protein breakfast',
    items: [
      {
        id: itemId,
        name: 'Greek yogurt bowl',
        date: '2026-07-24',
        mealType: 'breakfast',
        brandName: 'Local dairy',
        calories: 420,
        protein: 38,
        carbs: 45,
        fats: 10,
        baseCalories: 210,
        baseProtein: 19,
        baseCarbs: 22.5,
        baseFats: 5,
        source: 'custom',
        externalId: 'greek-yogurt-bowl',
        attribution: {
          provider: 'user',
          text: 'Saved from nutrition diary',
        },
        servingSize: 250,
        servingUnit: 'g',
        quantity: 2,
        createdAt: '2026-07-24T09:00:00.000Z',
      },
    ],
    createdAt: '2026-07-24T10:00:00.000Z',
    updatedAt: '2026-07-24T11:00:00.000Z',
  },
  ...overrides,
});

const createRepositories = (existingUserId: string | null = null) => {
  const getById = vi
    .fn()
    .mockResolvedValue(
      existingUserId ? { id: entityId, userId: existingUserId } : null,
    );
  const upsert = vi.fn().mockResolvedValue({ id: entityId, userId });
  const softDelete = vi.fn().mockResolvedValue({ id: entityId, userId });
  const repositories = {
    mealTemplates: { getById, upsert, softDelete },
  } as unknown as RepositoryLayer;
  return { repositories, upsert, softDelete };
};

describe('meal template sync dispatcher', () => {
  it('recognizes canonical and snake-case entity names', () => {
    expect(isMealTemplateEntity('mealTemplates')).toBe(true);
    expect(isMealTemplateEntity('meal_templates')).toBe(true);
    expect(isMealTemplateEntity('foodEntries')).toBe(false);
  });

  it('validates and materializes a normalized nested food snapshot', async () => {
    const input = operation();
    expect(() => validateMealTemplateOperation(input)).not.toThrow();
    const { repositories, upsert } = createRepositories();

    await applyMealTemplateOperation(
      repositories,
      userId,
      deviceId,
      7,
      input,
      new Date('2026-07-24T12:00:00.000Z'),
    );

    expect(upsert).toHaveBeenCalledWith({
      id: entityId,
      userId,
      name: 'High protein breakfast',
      snapshot: {
        schemaVersion: 1,
        items: [
          expect.objectContaining({
            id: itemId,
            name: 'Greek yogurt bowl',
            source: 'custom',
            calories: 420,
            createdAt: '2026-07-24T09:00:00.000Z',
          }),
        ],
      },
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-24T10:00:00.000Z'),
      updatedAt: new Date('2026-07-24T11:00:00.000Z'),
    });
  });

  it('rejects duplicate item ids, invalid dates and unknown fields', () => {
    const basePayload = operation().payload as Record<string, unknown>;
    const items = basePayload.items as Record<string, unknown>[];
    expect(() =>
      validateMealTemplateOperation(
        operation({ payload: { ...basePayload, items: [items[0], items[0]] } }),
      ),
    ).toThrow('Meal template item ids must be unique');

    expect(() =>
      validateMealTemplateOperation(
        operation({
          payload: {
            ...basePayload,
            items: [{ ...items[0], date: '2026-02-30' }],
          },
        }),
      ),
    ).toThrow('Invalid items.date');

    expect(() =>
      validateMealTemplateOperation(
        operation({ payload: { ...basePayload, unexpected: true } }),
      ),
    ).toThrow();
  });

  it('enforces ownership and supports tombstones', async () => {
    const foreign = createRepositories('99999999-9999-4999-8999-999999999999');
    await expect(
      applyMealTemplateOperation(
        foreign.repositories,
        userId,
        deviceId,
        2,
        operation(),
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });

    const local = createRepositories(userId);
    await applyMealTemplateOperation(
      local.repositories,
      userId,
      deviceId,
      8,
      operation({ operationType: 'delete' }),
      new Date('2026-07-24T13:00:00.000Z'),
    );
    expect(local.softDelete).toHaveBeenCalledWith({
      id: entityId,
      userId,
      deviceId,
      revision: 8,
      deletedAt: new Date('2026-07-24T13:00:00.000Z'),
    });
  });
});
