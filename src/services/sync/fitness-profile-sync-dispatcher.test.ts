import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyDispatchedSyncEntityOperation,
  validateDispatchedSyncEntityOperation,
} from './sync-operation-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const profileId = '33333333-3333-4333-8333-333333333333';
const activeTrainingProgramId = '55555555-5555-4555-8555-555555555555';
const appliedAt = new Date('2026-07-23T12:00:00.000Z');

const makeOperation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'fitnessProfiles',
  entityId: profileId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'queue:fitnessProfiles:profile:create',
  payload: {
    schemaVersion: 1,
    id: profileId,
    dateOfBirth: '2000-05-12',
    calculationSex: 'male',
    heightCm: 175,
    goal: 'fat_loss',
    activityLevel: 'moderate',
    trainingExperience: 'intermediate',
    trainingDaysPerWeek: 4,
    targetWeightKg: 68,
    targetWeeklyWeightChangeKg: -0.4,
    activeTrainingProgramId,
    createdAt: '2026-07-23T10:00:00.000Z',
    updatedAt: '2026-07-23T11:00:00.000Z',
  },
  ...overrides,
});

const makeRepositories = () => {
  const upsert = vi.fn(async () => ({ id: profileId, userId }));
  const softDelete = vi.fn(async () => ({ id: profileId, userId }));
  const getById = vi.fn(async () => null);
  const getByUserId = vi.fn(async () => null);
  const repositories = {
    fitnessProfiles: {
      getById,
      getByUserId,
      upsert,
      softDelete,
    },
  } as unknown as RepositoryLayer;

  return { repositories, getById, getByUserId, upsert, softDelete };
};

describe('fitness profile sync dispatcher', () => {
  it('materializes a validated full profile snapshot', async () => {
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
      id: profileId,
      userId,
      dateOfBirth: new Date('2000-05-12T00:00:00.000Z'),
      calculationSex: 'male',
      heightCm: 175,
      goal: 'fat_loss',
      activityLevel: 'moderate',
      trainingExperience: 'intermediate',
      trainingDaysPerWeek: 4,
      targetWeightKg: 68,
      targetWeeklyWeightChangeKg: -0.4,
      activeTrainingProgramId,
      deviceId,
      revision: 12,
      createdAt: new Date('2026-07-23T10:00:00.000Z'),
      updatedAt: new Date('2026-07-23T11:00:00.000Z'),
    });
  });

  it('materializes an explicit default-program selection as null', async () => {
    const { repositories, upsert } = makeRepositories();
    const operation = makeOperation();

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      13,
      {
        ...operation,
        payload: {
          ...(operation.payload ?? {}),
          activeTrainingProgramId: null,
        },
      },
      appliedAt,
    );

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ activeTrainingProgramId: null }),
    );
  });

  it('treats a legacy snapshot without the selector as default during rollout', async () => {
    const { repositories, upsert } = makeRepositories();
    const operation = makeOperation();
    const payload = { ...(operation.payload ?? {}) };
    delete payload.activeTrainingProgramId;

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      14,
      { ...operation, payload },
      appliedAt,
    );

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ activeTrainingProgramId: null }),
    );
  });

  it('requires every pre-existing nullable profile field in an upsert snapshot', () => {
    const operation = makeOperation();
    const payload = { ...(operation.payload ?? {}) };
    delete payload.calculationSex;

    expect(() =>
      validateDispatchedSyncEntityOperation({ ...operation, payload }),
    ).toThrow();
  });

  it('rejects an invalid active training program selector', () => {
    const operation = makeOperation();

    expect(() =>
      validateDispatchedSyncEntityOperation({
        ...operation,
        payload: {
          ...(operation.payload ?? {}),
          activeTrainingProgramId: 'default-program',
        },
      }),
    ).toThrow();
  });

  it('rejects invalid dates, enums and ranges', () => {
    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: {
            ...(makeOperation().payload ?? {}),
            dateOfBirth: '2000-02-30',
          },
        }),
      ),
    ).toThrow('Invalid dateOfBirth');

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: {
            ...(makeOperation().payload ?? {}),
            goal: 'extreme_cut',
          },
        }),
      ),
    ).toThrow();

    expect(() =>
      validateDispatchedSyncEntityOperation(
        makeOperation({
          payload: {
            ...(makeOperation().payload ?? {}),
            trainingDaysPerWeek: 8,
          },
        }),
      ),
    ).toThrow();
  });

  it('soft-deletes without requiring a payload', async () => {
    const { repositories, softDelete, upsert } = makeRepositories();
    const operation = makeOperation({ operationType: 'delete' });
    delete operation.payload;

    await applyDispatchedSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      15,
      operation,
      appliedAt,
    );

    expect(softDelete).toHaveBeenCalledWith({
      id: profileId,
      userId,
      deviceId,
      revision: 15,
      deletedAt: appliedAt,
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('rejects cross-user ownership', async () => {
    const { repositories, getById } = makeRepositories();
    getById.mockResolvedValueOnce({
      id: profileId,
      userId: '99999999-9999-4999-8999-999999999999',
    } as never);

    await expect(
      applyDispatchedSyncEntityOperation(
        repositories,
        userId,
        deviceId,
        16,
        makeOperation(),
        appliedAt,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });
  });

  it('rejects a second profile id for the same user', async () => {
    const { repositories, getByUserId, upsert } = makeRepositories();
    getByUserId.mockResolvedValueOnce({
      id: '44444444-4444-4444-8444-444444444444',
      userId,
    } as never);

    await expect(
      applyDispatchedSyncEntityOperation(
        repositories,
        userId,
        deviceId,
        17,
        makeOperation(),
        appliedAt,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_FITNESS_PROFILE_ID_CONFLICT' });
    expect(upsert).not.toHaveBeenCalled();
  });
});
