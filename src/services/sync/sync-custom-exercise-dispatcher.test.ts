import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyCustomExerciseOperation,
  isCustomExerciseEntity,
  validateCustomExerciseOperation,
} from './sync-custom-exercise-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';

const operation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'customExercises',
  entityId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'custom-exercise-sync-1',
  payload: {
    schemaVersion: 1,
    id: entityId,
    name: 'Cable Y Raise',
    aliases: ['Cable Y-Raise'],
    category: 'shoulders',
    primaryMuscles: ['lateral deltoid'],
    secondaryMuscles: ['trapezius'],
    equipment: ['cable'],
    movementPattern: ['shoulder abduction'],
    difficulty: 'intermediate',
    exerciseType: 'isolation',
    unilateral: false,
    tags: ['shoulders'],
    instructions: ['Raise the handles in a Y path.'],
    tips: ['Keep the load controlled.'],
    commonMistakes: ['Shrugging excessively.'],
    estimatedSetupTime: 45,
    muscleGroup: 'Shoulders',
    notes: 'User-created variation',
    isCustom: true,
    source: 'user',
    favorite: true,
    metadata: { origin: 'exercise-library' },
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
    customExercises: { getById, upsert, softDelete },
  } as unknown as RepositoryLayer;
  return { repositories, getById, upsert, softDelete };
};

describe('custom exercise sync dispatcher', () => {
  it('recognizes canonical and snake-case entity names', () => {
    expect(isCustomExerciseEntity('customExercises')).toBe(true);
    expect(isCustomExerciseEntity('custom_exercises')).toBe(true);
    expect(isCustomExerciseEntity('exerciseCatalog')).toBe(false);
  });

  it('validates and materializes a user-owned exercise snapshot', async () => {
    const input = operation();
    expect(() => validateCustomExerciseOperation(input)).not.toThrow();
    const { repositories, upsert } = createRepositories();

    await applyCustomExerciseOperation(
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
      name: 'Cable Y Raise',
      muscleGroup: 'Shoulders',
      snapshot: expect.objectContaining({
        schemaVersion: 1,
        aliases: ['Cable Y-Raise'],
        primaryMuscles: ['lateral deltoid'],
        exerciseType: 'isolation',
        source: 'user',
        favorite: true,
      }),
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-24T10:00:00.000Z'),
      updatedAt: new Date('2026-07-24T11:00:00.000Z'),
    });
  });

  it('rejects payload identity mismatch and non-custom payloads', () => {
    expect(() =>
      validateCustomExerciseOperation(
        operation({
          payload: {
            ...operation().payload,
            id: '44444444-4444-4444-8444-444444444444',
          },
        }),
      ),
    ).toThrow('Payload id does not match entityId');

    expect(() =>
      validateCustomExerciseOperation(
        operation({
          payload: { ...operation().payload, isCustom: false },
        }),
      ),
    ).toThrow();
  });

  it('enforces ownership and supports tombstones', async () => {
    const foreign = createRepositories('99999999-9999-4999-8999-999999999999');
    await expect(
      applyCustomExerciseOperation(
        foreign.repositories,
        userId,
        deviceId,
        2,
        operation(),
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });

    const local = createRepositories(userId);
    await applyCustomExerciseOperation(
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
