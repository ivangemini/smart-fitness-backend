import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const bodyMeasurementPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    metric: z.enum([
      'waist',
      'chest',
      'hips',
      'shoulders',
      'neck',
      'upper_arm',
      'thigh',
      'calf',
      'body_fat',
      'custom',
    ]),
    label: z.string().trim().min(1).max(160),
    numericValue: z.coerce.number().finite().positive().max(100_000),
    unit: z.enum(['cm', 'in', 'percent']),
    measuredAt: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict();

export const isBodyMeasurementEntity = (entityType: string): boolean =>
  entityType === 'bodyMeasurements' || entityType === 'body_measurements';

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseBodyMeasurementPayload = (operation: SyncOperationInput) => {
  const payload = bodyMeasurementPayloadSchema.parse(operation.payload ?? {});
  if (payload.id && payload.id !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }
  if (payload.metric === 'body_fat' && payload.unit !== 'percent') {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      'Body fat measurements require percent units',
    );
  }
  if (payload.metric !== 'body_fat' && payload.unit === 'percent') {
    throw new AppError(
      400,
      'SYNC_INVALID_ENTITY_PAYLOAD',
      'Percent units are reserved for body fat measurements',
    );
  }

  const measuredAt = parseDateTime(payload.measuredAt, 'measuredAt');
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, measuredAt, createdAt, updatedAt };
};

export const validateBodyMeasurementOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') return;
  parseBodyMeasurementPayload(operation);
};

export const applyBodyMeasurementOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateBodyMeasurementOperation(operation);
  const existing = await repositories.bodyMeasurements.getById(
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
    await repositories.bodyMeasurements.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, measuredAt, createdAt, updatedAt } =
    parseBodyMeasurementPayload(operation);
  await repositories.bodyMeasurements.upsert({
    id: operation.entityId,
    userId,
    measuredAt,
    measurementType: payload.metric,
    bodyPart: payload.label,
    value: payload.numericValue,
    unit: payload.unit,
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};
