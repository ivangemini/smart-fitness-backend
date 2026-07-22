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

const isNutritionTargetEntity = (entityType: string): boolean =>
  entityType === 'nutritionTargets' || entityType === 'nutrition_targets';

const parseDate = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseNutritionTargetPayload = (operation: SyncOperationInput) => {
  const payload = nutritionTargetPayloadSchema.parse(operation.payload ?? {});
  if (payload.id && payload.id !== operation.entityId) {
    throw new AppError(400, 'SYNC_ENTITY_ID_MISMATCH', 'Payload id does not match entityId');
  }

  const effectiveFrom = parseDate(payload.effectiveFrom, 'effectiveFrom');
  const createdAt = parseDate(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDate(payload.updatedAt, 'updatedAt')
    : createdAt;

  return { payload, effectiveFrom, createdAt, updatedAt };
};

export const validateDispatchedSyncEntityOperation = (
  operation: SyncOperationInput,
): void => {
  if (!isNutritionTargetEntity(operation.entityType)) {
    validateExistingSyncEntityOperation(operation);
    return;
  }

  if (operation.operationType === 'delete') {
    return;
  }

  parseNutritionTargetPayload(operation);
};

export const applyDispatchedSyncEntityOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  if (!isNutritionTargetEntity(operation.entityType)) {
    await applyExistingSyncEntityOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }

  validateDispatchedSyncEntityOperation(operation);
  const existing = await repositories.nutritionTargets.getById(operation.entityId);
  if (existing && existing.userId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }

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