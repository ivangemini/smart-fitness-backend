import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const nutritionLibraryPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    libraryId: z.string().trim().min(1).max(512),
    kind: z.enum(['custom', 'provider-favorite']),
    name: z.string().trim().min(1).max(240),
    brandName: z.string().trim().max(240).optional(),
    calories: z.number().finite().min(0).max(100_000),
    protein: z.number().finite().min(0).max(10_000),
    carbs: z.number().finite().min(0).max(10_000),
    fats: z.number().finite().min(0).max(10_000),
    servingSize: z.number().finite().positive().max(1_000_000),
    servingUnit: z.string().trim().min(1).max(80),
    quantity: z.string().trim().min(1).max(80),
    source: z.string().trim().min(1).max(120),
    externalId: z.string().trim().max(512).optional(),
    attribution: z.record(z.string(), z.unknown()).optional(),
    savedAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    revision: z.number().int().min(0),
  })
  .strict();

export const isNutritionLibraryEntity = (entityType: string): boolean =>
  entityType === 'nutritionLibraryItems' ||
  entityType === 'nutrition_library_items';

const parsePayload = (operation: SyncOperationInput) => {
  const payload = nutritionLibraryPayloadSchema.parse(operation.payload ?? {});
  if (payload.libraryId !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload libraryId does not match entityId',
    );
  }
  return payload;
};

export const validateNutritionLibraryOperation = (
  operation: SyncOperationInput,
): void => {
  if (!operation.entityId.trim() || operation.entityId.length > 512) {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_ID',
      'Invalid Nutrition library entityId',
    );
  }
  if (operation.operationType === 'delete') return;
  parsePayload(operation);
};

export const applyNutritionLibraryOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateNutritionLibraryOperation(operation);

  if (operation.operationType === 'delete') {
    await repositories.nutritionLibraryItems.softDelete({
      userId,
      libraryId: operation.entityId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const payload = parsePayload(operation);
  await repositories.nutritionLibraryItems.upsert({
    userId,
    libraryId: payload.libraryId,
    kind: payload.kind,
    name: payload.name,
    snapshot: payload,
    deviceId,
    revision,
    createdAt: new Date(payload.savedAt),
    updatedAt: new Date(payload.updatedAt),
  });
};
