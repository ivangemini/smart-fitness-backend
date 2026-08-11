import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applySyncEntityOperation as applyExistingSyncEntityOperation,
  validateSyncEntityOperation as validateExistingSyncEntityOperation,
} from './sync-entity-applier.js';

const nutritionTargetPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    calories: z.coerce.number().int().positive().max(100_000),
    protein: z.coerce.number().int().nonnegative().max(10_000),
    carbs: z.coerce.number().int().nonnegative().max(10_000),
    fats: z.coerce.number().int().nonnegative().max(10_000),
    fiber: z.coerce.number().int().nonnegative().max(10_000).optional(),
    waterMl: z.coerce.number().int().nonnegative().max(1_000_000).optional(),
    effectiveFrom: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strip();

const canonicalRpeSchema = z.union([
  z.literal(6),
  z.literal(6.5),
  z.literal(7),
  z.literal(7.5),
  z.literal(8),
  z.literal(8.5),
  z.literal(9),
  z.literal(9.5),
  z.literal(10),
]);

const workoutTemplateExerciseSchema = z
  .object({
    id: z.string().trim().min(1).max(160),
    name: z.string().trim().min(1).max(200),
    muscleGroup: z.string().trim().min(1).max(100).optional(),
    isCustom: z.boolean().default(false),
    createdAt: z.string().min(1),
  })
  .strip();

const workoutTemplatePrescriptionSetSchema = z
  .object({
    sourceSetId: z.string().uuid().optional(),
    exerciseId: z.string().trim().min(1).max(160),
    exerciseName: z.string().trim().min(1).max(200),
    weight: z.coerce.number().finite().nonnegative().max(2_000),
    reps: z.coerce.number().int().min(1).max(100),
    targetRpe: canonicalRpeSchema,
    adjustment: z.enum(['decrease', 'maintain', 'increase']).optional(),
    rationaleCode: z.string().trim().min(1).max(100).optional(),
  })
  .strip();

const workoutTemplateCoachMetadataSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: z.string().uuid(),
    sourceSessionId: z.string().uuid(),
    strategy: z.enum(['deload', 'maintain', 'progress']),
    confirmedAt: z.string().min(1),
  })
  .strict();

const workoutTemplatePayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5_000).optional(),
    duration: z.string().trim().min(1).max(64),
    exercises: z.array(workoutTemplateExerciseSchema).min(1).max(100),
    prescription: z
      .array(workoutTemplatePrescriptionSetSchema)
      .min(1)
      .max(100)
      .optional(),
    coachMetadata: workoutTemplateCoachMetadataSchema.optional(),
    isCustom: z.boolean().default(true),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strip();

const nullableNumber = (minimum: number, maximum: number) =>
  z.coerce.number().finite().min(minimum).max(maximum).nullable();

const fitnessProfilePayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    calculationSex: z.enum(['male', 'female']).nullable(),
    heightCm: nullableNumber(50, 300),
    goal: z
      .enum(['maintain', 'fat_loss', 'muscle_gain', 'recomposition'])
      .nullable(),
    activityLevel: z
      .enum(['sedentary', 'light', 'moderate', 'high', 'very_high'])
      .nullable(),
    trainingExperience: z
      .enum(['beginner', 'intermediate', 'advanced'])
      .nullable(),
    trainingDaysPerWeek: z.coerce.number().int().min(0).max(7).nullable(),
    targetWeightKg: nullableNumber(0.001, 1_000),
    targetWeeklyWeightChangeKg: nullableNumber(-5, 5),
    activeTrainingProgramId: z.string().uuid().nullable().optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict();

const isNutritionTargetEntity = (entityType: string): boolean =>
  entityType === 'nutritionTargets' || entityType === 'nutrition_targets';

const isFitnessProfileEntity = (entityType: string): boolean =>
  entityType === 'fitnessProfiles' || entityType === 'fitness_profiles';

const isWorkoutTemplateEntity = (entityType: string): boolean =>
  entityType === 'workouts' ||
  entityType === 'workoutTemplates' ||
  entityType === 'workout_templates';

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseDateOnly = (value: string | null, field: string): Date | null => {
  if (value === null) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  const today = new Date().toISOString().slice(0, 10);
  if (value < '1900-01-01' || value > today) {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      `${field} is out of range`,
    );
  }
  return parsed;
};

const assertPayloadId = (
  operation: SyncOperationInput,
  payloadId: string | undefined,
): void => {
  if (payloadId && payloadId !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }
};

const parseNutritionTargetPayload = (operation: SyncOperationInput) => {
  const payload = nutritionTargetPayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(operation, payload.id);
  const effectiveFrom = parseDateTime(payload.effectiveFrom, 'effectiveFrom');
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, effectiveFrom, createdAt, updatedAt };
};

const parseWorkoutTemplatePayload = (operation: SyncOperationInput) => {
  const payload = workoutTemplatePayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(operation, payload.id);
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  for (const exercise of payload.exercises) {
    parseDateTime(exercise.createdAt, 'exercises.createdAt');
  }
  if (payload.coachMetadata) {
    parseDateTime(
      payload.coachMetadata.confirmedAt,
      'coachMetadata.confirmedAt',
    );
  }

  const exerciseIds = new Set<string>();
  for (const exercise of payload.exercises) {
    if (exerciseIds.has(exercise.id)) {
      throw new AppError(
        400,
        'SYNC_INVALID_ENTITY_PAYLOAD',
        'Workout template exercise ids must be unique',
      );
    }
    exerciseIds.add(exercise.id);
  }

  const sourceSetIds = new Set<string>();
  for (const set of payload.prescription ?? []) {
    if (!exerciseIds.has(set.exerciseId)) {
      throw new AppError(
        400,
        'SYNC_INVALID_ENTITY_PAYLOAD',
        'Prescription exercises must exist in the workout template exercise list',
      );
    }
    if (set.sourceSetId) {
      if (sourceSetIds.has(set.sourceSetId)) {
        throw new AppError(
          400,
          'SYNC_INVALID_ENTITY_PAYLOAD',
          'Prescription source set ids must be unique',
        );
      }
      sourceSetIds.add(set.sourceSetId);
    }
  }
  if (
    (payload.prescription && !payload.coachMetadata) ||
    (!payload.prescription && payload.coachMetadata)
  ) {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      'Prescription and coach metadata must be supplied together',
    );
  }

  return { payload, createdAt, updatedAt };
};

const parseFitnessProfilePayload = (operation: SyncOperationInput) => {
  const payload = fitnessProfilePayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(operation, payload.id);
  const dateOfBirth = parseDateOnly(payload.dateOfBirth, 'dateOfBirth');
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, dateOfBirth, createdAt, updatedAt };
};

export const validateDispatchedSyncEntityOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') {
    if (
      isNutritionTargetEntity(operation.entityType) ||
      isFitnessProfileEntity(operation.entityType) ||
      isWorkoutTemplateEntity(operation.entityType)
    ) {
      return;
    }
    validateExistingSyncEntityOperation(operation);
    return;
  }

  if (isNutritionTargetEntity(operation.entityType)) {
    parseNutritionTargetPayload(operation);
    return;
  }
  if (isFitnessProfileEntity(operation.entityType)) {
    parseFitnessProfilePayload(operation);
    return;
  }
  if (isWorkoutTemplateEntity(operation.entityType)) {
    parseWorkoutTemplatePayload(operation);
    return;
  }
  validateExistingSyncEntityOperation(operation);
};

const assertEntityOwnership = (
  existingUserId: string | null,
  userId: string,
): void => {
  if (existingUserId !== null && existingUserId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }
};

const applyNutritionTargetOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const existing = await repositories.nutritionTargets.getById(
    operation.entityId,
  );
  assertEntityOwnership(existing?.userId ?? null, userId);
  if (operation.operationType === 'delete') {
    await repositories.nutritionTargets.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }
  const { payload, effectiveFrom, createdAt, updatedAt } =
    parseNutritionTargetPayload(operation);
  await repositories.nutritionTargets.upsert({
    id: operation.entityId,
    userId,
    effectiveFrom,
    effectiveTo: null,
    calories: payload.calories,
    proteinGrams: payload.protein,
    carbsGrams: payload.carbs,
    fatGrams: payload.fats,
    fiberGrams: payload.fiber ?? null,
    waterMl: payload.waterMl ?? null,
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};

const applyWorkoutTemplateOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const existing = await repositories.workoutTemplates.getById(
    operation.entityId,
  );
  assertEntityOwnership(existing?.userId ?? null, userId);
  if (operation.operationType === 'delete') {
    await repositories.workoutTemplates.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }
  const { payload, createdAt, updatedAt } =
    parseWorkoutTemplatePayload(operation);
  await repositories.workoutTemplates.upsert({
    id: operation.entityId,
    userId,
    title: payload.title,
    description: payload.description ?? null,
    snapshot: {
      schemaVersion: 1,
      duration: payload.duration,
      exercises: payload.exercises,
      ...(payload.prescription ? { prescription: payload.prescription } : {}),
      ...(payload.coachMetadata
        ? { coachMetadata: payload.coachMetadata }
        : {}),
      isCustom: payload.isCustom,
    },
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};

const applyFitnessProfileOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  const [existingById, existingForUser] = await Promise.all([
    repositories.fitnessProfiles.getById(operation.entityId),
    repositories.fitnessProfiles.getByUserId(userId),
  ]);
  assertEntityOwnership(existingById?.userId ?? null, userId);
  if (existingForUser && existingForUser.id !== operation.entityId) {
    throw new AppError(
      409,
      'SYNC_FITNESS_PROFILE_ID_CONFLICT',
      'A different fitness profile already exists for this user',
      {
        existingProfileId: existingForUser.id,
        requestedProfileId: operation.entityId,
      },
    );
  }
  if (operation.operationType === 'delete') {
    await repositories.fitnessProfiles.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }
  const { payload, dateOfBirth, createdAt, updatedAt } =
    parseFitnessProfilePayload(operation);
  await repositories.fitnessProfiles.upsert({
    id: operation.entityId,
    userId,
    dateOfBirth,
    calculationSex: payload.calculationSex,
    heightCm: payload.heightCm,
    goal: payload.goal,
    activityLevel: payload.activityLevel,
    trainingExperience: payload.trainingExperience,
    trainingDaysPerWeek: payload.trainingDaysPerWeek,
    targetWeightKg: payload.targetWeightKg,
    targetWeeklyWeightChangeKg: payload.targetWeeklyWeightChangeKg,
    activeTrainingProgramId: payload.activeTrainingProgramId ?? null,
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};

export const applyDispatchedSyncEntityOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateDispatchedSyncEntityOperation(operation);
  if (isNutritionTargetEntity(operation.entityType)) {
    await applyNutritionTargetOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isFitnessProfileEntity(operation.entityType)) {
    await applyFitnessProfileOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isWorkoutTemplateEntity(operation.entityType)) {
    await applyWorkoutTemplateOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  await applyExistingSyncEntityOperation(
    repositories,
    userId,
    deviceId,
    revision,
    operation,
    appliedAt,
  );
};
