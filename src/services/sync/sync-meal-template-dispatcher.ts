import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const attributionSchema = z
  .object({
    provider: z.string().trim().min(1).max(160),
    text: z.string().trim().min(1).max(1_000),
    url: z.string().trim().url().max(2_000).optional(),
  })
  .strict();

const optionalNonnegative = z.coerce
  .number()
  .finite()
  .nonnegative()
  .max(1_000_000)
  .optional();
const optionalPositive = z.coerce
  .number()
  .finite()
  .positive()
  .max(1_000_000)
  .optional();

const mealTemplateItemSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    brandName: z.string().trim().min(1).max(160).optional(),
    calories: z.coerce.number().int().nonnegative().max(100_000),
    protein: z.coerce.number().finite().nonnegative().max(10_000),
    carbs: z.coerce.number().finite().nonnegative().max(10_000),
    fats: z.coerce.number().finite().nonnegative().max(10_000),
    baseCalories: optionalNonnegative,
    baseProtein: optionalNonnegative,
    baseCarbs: optionalNonnegative,
    baseFats: optionalNonnegative,
    source: z.enum([
      'manual',
      'local',
      'fatsecret',
      'openfoodfacts',
      'custom',
      'usda',
    ]),
    externalId: z.string().trim().min(1).max(200).optional(),
    attribution: attributionSchema.optional(),
    servingSize: optionalPositive,
    servingUnit: z.string().trim().min(1).max(64).optional(),
    quantity: optionalPositive,
    createdAt: z.string().min(1),
  })
  .strict();

const mealTemplatePayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(160),
    items: z.array(mealTemplateItemSchema).min(1).max(200),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict();

export const isMealTemplateEntity = (entityType: string): boolean =>
  entityType === 'mealTemplates' || entityType === 'meal_templates';

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const assertDateOnly = (value: string, field: string): void => {
  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
};

const parseMealTemplatePayload = (operation: SyncOperationInput) => {
  const payload = mealTemplatePayloadSchema.parse(operation.payload ?? {});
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
  const itemIds = new Set<string>();
  const items = payload.items.map((item) => {
    if (itemIds.has(item.id)) {
      throw new AppError(
        400,
        'SYNC_INVALID_ENTITY_PAYLOAD',
        'Meal template item ids must be unique',
      );
    }
    itemIds.add(item.id);
    assertDateOnly(item.date, 'items.date');
    const itemCreatedAt = parseDateTime(item.createdAt, 'items.createdAt');
    return { ...item, createdAt: itemCreatedAt.toISOString() };
  });

  return { payload, items, createdAt, updatedAt };
};

export const validateMealTemplateOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') return;
  parseMealTemplatePayload(operation);
};

export const applyMealTemplateOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateMealTemplateOperation(operation);
  const existing = await repositories.mealTemplates.getById(operation.entityId);
  if (existing && existing.userId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }

  if (operation.operationType === 'delete') {
    await repositories.mealTemplates.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, items, createdAt, updatedAt } =
    parseMealTemplatePayload(operation);
  await repositories.mealTemplates.upsert({
    id: operation.entityId,
    userId,
    name: payload.name,
    snapshot: {
      schemaVersion: 1,
      items,
    },
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};
