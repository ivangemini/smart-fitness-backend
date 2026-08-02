import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const stringListSchema = (maximumItems: number, maximumLength: number) =>
  z.array(z.string().trim().min(1).max(maximumLength)).max(maximumItems);

const customExercisePayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(160),
    aliases: stringListSchema(50, 160).default([]),
    category: z.string().trim().min(1).max(120).optional(),
    primaryMuscles: stringListSchema(30, 120).default([]),
    secondaryMuscles: stringListSchema(30, 120).default([]),
    equipment: stringListSchema(30, 160).default([]),
    movementPattern: stringListSchema(30, 120).default([]),
    difficulty: z
      .enum(['beginner', 'intermediate', 'advanced'])
      .default('intermediate'),
    exerciseType: z
      .enum(['compound', 'isolation', 'cardio', 'mobility', 'skill'])
      .default('compound'),
    unilateral: z.boolean().default(false),
    tags: stringListSchema(50, 120).default([]),
    instructions: stringListSchema(100, 2_000).default([]),
    tips: stringListSchema(100, 2_000).default([]),
    commonMistakes: stringListSchema(100, 2_000).default([]),
    estimatedSetupTime: z.coerce.number().int().min(0).max(86_400).optional(),
    muscleGroup: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(5_000).optional(),
    isCustom: z.literal(true),
    source: z.enum(['user', 'imported', 'remote']).default('user'),
    favorite: z.boolean().default(false),
    metadata: z.record(z.string(), z.unknown()).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict();

export const isCustomExerciseEntity = (entityType: string): boolean =>
  entityType === 'customExercises' || entityType === 'custom_exercises';

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseCustomExercisePayload = (operation: SyncOperationInput) => {
  const payload = customExercisePayloadSchema.parse(operation.payload ?? {});
  if (payload.id && payload.id !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, createdAt, updatedAt };
};

export const validateCustomExerciseOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') return;
  parseCustomExercisePayload(operation);
};

export const applyCustomExerciseOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateCustomExerciseOperation(operation);
  const existing = await repositories.customExercises.getById(
    operation.entityId,
  );
  if (existing && existing.userId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }

  if (operation.operationType === 'delete') {
    await repositories.customExercises.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, createdAt, updatedAt } =
    parseCustomExercisePayload(operation);
  await repositories.customExercises.upsert({
    id: operation.entityId,
    userId,
    name: payload.name,
    muscleGroup: payload.muscleGroup ?? null,
    snapshot: {
      schemaVersion: 1,
      aliases: payload.aliases,
      ...(payload.category ? { category: payload.category } : {}),
      primaryMuscles: payload.primaryMuscles,
      secondaryMuscles: payload.secondaryMuscles,
      equipment: payload.equipment,
      movementPattern: payload.movementPattern,
      difficulty: payload.difficulty,
      exerciseType: payload.exerciseType,
      unilateral: payload.unilateral,
      tags: payload.tags,
      instructions: payload.instructions,
      tips: payload.tips,
      commonMistakes: payload.commonMistakes,
      ...(payload.estimatedSetupTime === undefined
        ? {}
        : { estimatedSetupTime: payload.estimatedSetupTime }),
      ...(payload.notes ? { notes: payload.notes } : {}),
      source: payload.source,
      favorite: payload.favorite,
      ...(payload.metadata ? { metadata: payload.metadata } : {}),
    },
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};
