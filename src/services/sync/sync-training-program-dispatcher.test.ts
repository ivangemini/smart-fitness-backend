import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyTrainingProgramOperation,
  isTrainingProgramEntity,
  validateTrainingProgramOperation,
} from './sync-training-program-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';
const workoutTemplateId = '44444444-4444-4444-8444-444444444444';

const operation = (overrides: Partial<SyncOperationInput> = {}): SyncOperationInput => ({
  entityType: 'trainingPrograms',
  entityId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'training-program-sync-1',
  payload: {
    schemaVersion: 1,
    id: entityId,
    name: 'Upper / Lower',
    description: 'Four day split',
    goal: 'hypertrophy',
    difficulty: 'intermediate',
    durationWeeks: 8,
    days: [
      {
        id: 'monday-upper',
        weekday: 'monday',
        workoutTemplateId,
        workoutTemplateName: 'Upper A',
      },
      {
        id: 'tuesday-rest',
        weekday: 'tuesday',
        restDay: true,
      },
    ],
    progression: {
      targetReps: 10,
      rir: 2,
      strategy: 'double progression',
    },
    isCustom: true,
    createdAt: '2026-07-23T10:00:00.000Z',
    updatedAt: '2026-07-23T11:00:00.000Z',
  },
  ...overrides,
});

const createRepositories = (existingUserId: string | null = null) => {
  const getById = vi.fn().mockResolvedValue(
    existingUserId ? { id: entityId, userId: existingUserId } : null,
  );
  const upsert = vi.fn().mockResolvedValue({ id: entityId, userId });
  const softDelete = vi.fn().mockResolvedValue({ id: entityId, userId });
  const repositories = {
    trainingPrograms: { getById, upsert, softDelete },
  } as unknown as RepositoryLayer;
  return { repositories, getById, upsert, softDelete };
};

describe('training program sync dispatcher', () => {
  it('recognizes canonical and snake-case entity names', () => {
    expect(isTrainingProgramEntity('trainingPrograms')).toBe(true);
    expect(isTrainingProgramEntity('training_programs')).toBe(true);
    expect(isTrainingProgramEntity('workouts')).toBe(false);
  });

  it('validates and materializes a normalized program snapshot', async () => {
    const input = operation();
    expect(() => validateTrainingProgramOperation(input)).not.toThrow();
    const { repositories, upsert } = createRepositories();

    await applyTrainingProgramOperation(
      repositories,
      userId,
      deviceId,
      7,
      input,
      new Date('2026-07-23T12:00:00.000Z'),
    );

    expect(upsert).toHaveBeenCalledWith({
      id: entityId,
      userId,
      name: 'Upper / Lower',
      description: 'Four day split',
      goal: 'hypertrophy',
      difficulty: 'intermediate',
      durationWeeks: 8,
      cadencePerWeek: 1,
      snapshot: {
        schemaVersion: 1,
        days: expect.any(Array),
        progression: {
          targetReps: 10,
          rir: 2,
          strategy: 'double progression',
        },
        isCustom: true,
      },
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-23T10:00:00.000Z'),
      updatedAt: new Date('2026-07-23T11:00:00.000Z'),
    });
  });

  it('rejects duplicate weekdays and incomplete training days', () => {
    const duplicate = operation({
      payload: {
        ...operation().payload,
        days: [
          { id: 'one', weekday: 'monday', workoutTemplateId },
          { id: 'two', weekday: 'monday', workoutTemplateId },
        ],
      },
    });
    expect(() => validateTrainingProgramOperation(duplicate)).toThrow(
      'Training program day ids and weekdays must be unique',
    );

    const incomplete = operation({
      payload: {
        ...operation().payload,
        days: [{ id: 'one', weekday: 'monday' }],
      },
    });
    expect(() => validateTrainingProgramOperation(incomplete)).toThrow(
      'Training days require a workout template id',
    );
  });

  it('enforces ownership and supports tombstones', async () => {
    const foreign = createRepositories('99999999-9999-4999-8999-999999999999');
    await expect(
      applyTrainingProgramOperation(
        foreign.repositories,
        userId,
        deviceId,
        2,
        operation(),
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });

    const local = createRepositories(userId);
    await applyTrainingProgramOperation(
      local.repositories,
      userId,
      deviceId,
      8,
      operation({ operationType: 'delete', payload: undefined }),
      new Date('2026-07-23T13:00:00.000Z'),
    );
    expect(local.softDelete).toHaveBeenCalledWith({
      id: entityId,
      userId,
      deviceId,
      revision: 8,
      deletedAt: new Date('2026-07-23T13:00:00.000Z'),
    });
  });
});
