import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const weightPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  weight: z.coerce.number().positive(),
  recordedAt: z.string().min(1),
  createdAt: z.string().min(1).optional(),
  updatedAt: z.string().min(1).optional(),
}).strip();

const parseDate = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

export async function applySyncEntityOperation(
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> {
  if (operation.entityType !== 'weightHistory' && operation.entityType !== 'weight_history') {
    throw new AppError(422, 'SYNC_UNSUPPORTED_ENTITY_TYPE', 'Sync entity type is not supported', {
      entityType: operation.entityType,
    });
  }

  const existing = await repositories.weightHistory.getById(operation.entityId);
  if (existing && existing.userId !== userId) {
    throw new AppError(403, 'SYNC_OWNERSHIP_VIOLATION', 'Entity does not belong to the authenticated user');
  }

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
  if (payload.id && payload.id !== operation.entityId) {
    throw new AppError(400, 'SYNC_ENTITY_ID_MISMATCH', 'Payload id does not match entityId');
  }

  await repositories.weightHistory.upsert({
    id: operation.entityId,
    userId,
    measuredAt: parseDate(payload.recordedAt, 'recordedAt'),
    value: payload.weight,
    unit: 'kg',
    source: 'mobile-sync',
    deviceId,
    revision,
    createdAt: payload.createdAt ? parseDate(payload.createdAt, 'createdAt') : appliedAt,
    updatedAt: payload.updatedAt ? parseDate(payload.updatedAt, 'updatedAt') : appliedAt,
  });
}
