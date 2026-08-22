import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const weightPayloadSchema = z
  .object({
    id: z.string().uuid().optional(),
    weight: z.coerce.number().positive(),
    recordedAt: z.string().min(1),
    createdAt: z.string().min(1).optional(),
    updatedAt: z.string().min(1).optional(),
  })
  .strip();

const workoutRpeSchema = z
  .number()
  .refine((value) => [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].includes(value), {
    message: 'RPE must be between 6 and 10 in 0.5 increments',
  });

const workoutSetBaseSchema = z
  .object({
    id: z.string().uuid(),
    exerciseId: z.string().trim().min(1).max(160),
    exerciseName: z.string().trim().min(1).max(200),
    weight: z.coerce.number().finite().nonnegative(),
    reps: z.coerce.number().int().nonnegative().max(1000),
    completed: z.boolean().default(true),
    targetRpe: workoutRpeSchema.optional(),
    actualRpe: workoutRpeSchema.optional(),
  })
  .strip();

const workoutSetV1Schema = workoutSetBaseSchema.extend({
  setType: z.never().optional(),
  supersetId: z.never().optional(),
});

const workoutSetV2Schema = workoutSetBaseSchema.extend({
  setType: z.enum(['working', 'warmup', 'backoff', 'drop', 'amrap']).optional(),
  supersetId: z.string().trim().min(1).max(160).optional(),
});

const workoutSessionBasePayloadSchema = z
  .object({
    id: z.string().uuid().optional(),
    workoutId: z.string().trim().min(1).max(255),
    workoutTitle: z.string().trim().min(1).max(255),
    startedAt: z.string().min(1),
    finishedAt: z.string().min(1),
    notes: z.string().trim().max(5000).optional(),
    updatedAt: z.string().min(1).optional(),
  })
  .strip();

const workoutSessionPayloadSchema = z.union([
  workoutSessionBasePayloadSchema.extend({
    schemaVersion: z.literal(1),
    sets: z.array(workoutSetV1Schema).max(1000),
  }),
  workoutSessionBasePayloadSchema.extend({
    schemaVersion: z.literal(2),
    sets: z.array(workoutSetV2Schema).max(1000),
  }),
]);

const foodSourceSchema = z.enum([
  'manual',
  'local',
  'fatsecret',
  'openfoodfacts',
  'custom',
  'usda',
]);

const mealTypeSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

const foodAttributionSchema = z
  .object({
    provider: z.string().trim().min(1).max(100),
    text: z.string().trim().min(1).max(500),
    url: z.string().url().max(1000).optional(),
  })
  .strip();

const foodEntryPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    consumedAt: z.string().min(1),
    mealType: mealTypeSchema,
    brandName: z.string().trim().min(1).max(160).optional(),
    calories: z.coerce.number().int().nonnegative().max(100_000),
    protein: z.coerce.number().finite().nonnegative().max(10_000),
    carbs: z.coerce.number().finite().nonnegative().max(10_000),
    fats: z.coerce.number().finite().nonnegative().max(10_000),
    baseCalories: z.coerce
      .number()
      .finite()
      .nonnegative()
      .max(100_000)
      .optional(),
    baseProtein: z.coerce
      .number()
      .finite()
      .nonnegative()
      .max(10_000)
      .optional(),
    baseCarbs: z.coerce.number().finite().nonnegative().max(10_000).optional(),
    baseFats: z.coerce.number().finite().nonnegative().max(10_000).optional(),
    source: foodSourceSchema,
    externalId: z.string().trim().min(1).max(200).optional(),
    attribution: foodAttributionSchema.optional(),
    servingSize: z.coerce
      .number()
      .finite()
      .positive()
      .max(1_000_000)
      .optional(),
    servingUnit: z.string().trim().min(1).max(32).optional(),
    quantity: z.coerce.number().finite().positive().max(1_000_000).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strip();

const isWeightHistoryEntity = (entityType: string): boolean =>
  entityType === 'weightHistory' || entityType === 'weight_history';

const isWorkoutSessionEntity = (entityType: string): boolean =>
  entityType === 'workoutSessions' || entityType === 'workout_sessions';

const isFoodEntryEntity = (entityType: string): boolean =>
  entityType === 'foodEntries' || entityType === 'food_entries';

const parseDate = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const assertPayloadId = (
  payloadId: string | undefined,
  entityId: string,
): void => {
  if (payloadId && payloadId !== entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }
};

const parseWorkoutSessionPayload = (operation: SyncOperationInput) => {
  const payload = workoutSessionPayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(payload.id, operation.entityId);
  const startedAt = parseDate(payload.startedAt, 'startedAt');
  const finishedAt = parseDate(payload.finishedAt, 'finishedAt');

  if (finishedAt.getTime() < startedAt.getTime()) {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      'finishedAt must not be before startedAt',
    );
  }

  if (payload.updatedAt) {
    parseDate(payload.updatedAt, 'updatedAt');
  }

  return { payload, startedAt, finishedAt };
};

const parseFoodEntryPayload = (operation: SyncOperationInput) => {
  const payload = foodEntryPayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(payload.id, operation.entityId);
  const consumedAt = parseDate(payload.consumedAt, 'consumedAt');
  const createdAt = parseDate(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDate(payload.updatedAt, 'updatedAt')
    : createdAt;

  if (payload.consumedAt.slice(0, 10) !== payload.date) {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      'Food entry date must match consumedAt',
    );
  }

  return { payload, consumedAt, createdAt, updatedAt };
};

export function validateSyncEntityOperation(
  operation: SyncOperationInput,
): void {
  if (
    !isWeightHistoryEntity(operation.entityType) &&
    !isWorkoutSessionEntity(operation.entityType) &&
    !isFoodEntryEntity(operation.entityType)
  ) {
    throw new AppError(
      422,
      'SYNC_UNSUPPORTED_ENTITY_TYPE',
      'Sync entity type is not supported',
      {
        entityType: operation.entityType,
      },
    );
  }

  if (operation.operationType === 'delete') {
    return;
  }

  if (isWeightHistoryEntity(operation.entityType)) {
    const payload = weightPayloadSchema.parse(operation.payload ?? {});
    assertPayloadId(payload.id, operation.entityId);
    parseDate(payload.recordedAt, 'recordedAt');
    if (payload.createdAt) {
      parseDate(payload.createdAt, 'createdAt');
    }
    if (payload.updatedAt) {
      parseDate(payload.updatedAt, 'updatedAt');
    }
    return;
  }

  if (isWorkoutSessionEntity(operation.entityType)) {
    parseWorkoutSessionPayload(operation);
    return;
  }

  parseFoodEntryPayload(operation);
}

const assertEntityOwnership = (
  existingUserId: string | undefined,
  userId: string,
): void => {
  if (existingUserId && existingUserId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }
};

const applyWeightHistoryOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const existing = await repositories.weightHistory.getById(operation.entityId);
  assertEntityOwnership(existing?.userId, userId);

  if (operation.operationType === 'delete') {
    await repositories.weightHistory.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const payload = weightPayloadSchema.parse(operation.payload ?? {});
  await repositories.weightHistory.upsert({
    id: operation.entityId,
    userId,
    measuredAt: parseDate(payload.recordedAt, 'recordedAt'),
    value: payload.weight,
    unit: 'kg',
    source: 'mobile-sync',
    deviceId,
    revision,
    createdAt: payload.createdAt
      ? parseDate(payload.createdAt, 'createdAt')
      : appliedAt,
    updatedAt: payload.updatedAt
      ? parseDate(payload.updatedAt, 'updatedAt')
      : appliedAt,
  });
};

const applyWorkoutSessionOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const existing = await repositories.workoutSessions.getById(
    operation.entityId,
  );
  assertEntityOwnership(existing?.userId, userId);

  if (operation.operationType === 'delete') {
    await repositories.workoutSessions.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, startedAt, finishedAt } =
    parseWorkoutSessionPayload(operation);
  const durationMinutes = Math.max(
    0,
    Math.floor((finishedAt.getTime() - startedAt.getTime()) / 60_000),
  );
  const normalizedSets = payload.sets.map((set) => ({
    id: set.id,
    exerciseId: set.exerciseId,
    exerciseName: set.exerciseName,
    weight: set.weight,
    reps: set.reps,
    completed: set.completed,
    ...(set.targetRpe === undefined ? {} : { targetRpe: set.targetRpe }),
    ...(set.actualRpe === undefined ? {} : { actualRpe: set.actualRpe }),
    ...('setType' in set && set.setType !== undefined
      ? { setType: set.setType }
      : {}),
    ...('supersetId' in set && set.supersetId !== undefined
      ? { supersetId: set.supersetId }
      : {}),
  }));

  await repositories.workoutSessions.upsert({
    id: operation.entityId,
    userId,
    startedAt,
    endedAt: finishedAt,
    durationMinutes,
    status: 'completed',
    notes: payload.notes ?? null,
    sessionData: {
      schemaVersion: payload.schemaVersion,
      workoutId: payload.workoutId,
      workoutTitle: payload.workoutTitle,
      sets: normalizedSets,
    },
    deviceId,
    revision,
    createdAt: appliedAt,
    updatedAt: payload.updatedAt
      ? parseDate(payload.updatedAt, 'updatedAt')
      : appliedAt,
  });
};

const applyFoodEntryOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const existing = await repositories.foodEntries.getById(operation.entityId);
  assertEntityOwnership(existing?.userId, userId);

  if (operation.operationType === 'delete') {
    await repositories.foodEntries.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, consumedAt, createdAt, updatedAt } =
    parseFoodEntryPayload(operation);
  await repositories.foodEntries.upsert({
    id: operation.entityId,
    userId,
    name: payload.name,
    brandName: payload.brandName ?? null,
    source: payload.source,
    externalId: payload.externalId ?? null,
    consumedAt,
    mealType: payload.mealType,
    quantity: payload.quantity ?? payload.servingSize ?? 1,
    unit: payload.servingUnit ?? 'serving',
    calories: payload.calories,
    proteinGrams: payload.protein,
    carbsGrams: payload.carbs,
    fatGrams: payload.fats,
    entryData: {
      schemaVersion: payload.schemaVersion,
      ...(payload.attribution ? { attribution: payload.attribution } : {}),
      ...(payload.baseCalories === undefined
        ? {}
        : { baseCalories: payload.baseCalories }),
      ...(payload.baseProtein === undefined
        ? {}
        : { baseProtein: payload.baseProtein }),
      ...(payload.baseCarbs === undefined
        ? {}
        : { baseCarbs: payload.baseCarbs }),
      ...(payload.baseFats === undefined ? {} : { baseFats: payload.baseFats }),
    },
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};

export async function applySyncEntityOperation(
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> {
  validateSyncEntityOperation(operation);

  if (isWeightHistoryEntity(operation.entityType)) {
    await applyWeightHistoryOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }

  if (isWorkoutSessionEntity(operation.entityType)) {
    await applyWorkoutSessionOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }

  await applyFoodEntryOperation(
    repositories,
    userId,
    deviceId,
    revision,
    operation,
    appliedAt,
  );
}
