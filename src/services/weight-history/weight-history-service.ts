import { z } from 'zod';

import type { SyncOperationDto } from '../../lib/sync.js';
import type { WeightHistoryRecord } from '../../repositories/weight-history-repository.js';

export const weightHistorySyncPayloadSchema = z
  .object({
    id: z.string().uuid().optional(),
    weight: z.coerce.number(),
    recordedAt: z.string().trim().min(1),
    createdAt: z.string().trim().min(1).optional(),
    updatedAt: z.string().trim().min(1).optional(),
    deletedAt: z.string().trim().min(1).nullable().optional(),
    revision: z.coerce.number().int().nonnegative().optional(),
    deviceId: z.string().uuid().optional(),
  })
  .strip();

export type WeightHistorySyncPayload = z.infer<typeof weightHistorySyncPayloadSchema>;

const toIso = (value: string | Date | null | undefined): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
};

export const normalizeWeightHistoryInput = (payload: unknown, entityId: string): WeightHistorySyncPayload => {
  const parsed = weightHistorySyncPayloadSchema.parse(payload);
  const id = parsed.id ?? entityId;
  if (id !== entityId) {
    throw new Error('weight history payload id must match entityId');
  }

  return {
    ...parsed,
    id,
  };
};

export const toWeightHistoryPayload = (record: WeightHistoryRecord) => ({
  id: record.id,
  userId: record.userId,
  weight: record.weight,
  recordedAt: record.recordedAt,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
  deletedAt: record.deletedAt,
  revision: record.revision,
  deviceId: record.deviceId,
});

export const toWeightHistoryOperationDto = (
  record: WeightHistoryRecord,
  operationType: SyncOperationDto['operationType'] = record.deletedAt ? 'delete' : 'upsert',
  status: SyncOperationDto['status'] = 'applied',
  idempotencyKey = `weight:${record.id}:${record.revision}`,
): SyncOperationDto => ({
  id: record.id,
  entityType: 'weightHistory',
  entityId: record.id,
  operationType,
  status,
  baseRevision: record.revision,
  revision: record.revision,
  idempotencyKey,
  payload: {
    ...toWeightHistoryPayload(record),
    deletedAt: toIso(record.deletedAt),
  },
  error: null,
  appliedAt: record.deletedAt ?? record.updatedAt,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

export type WeightHistoryService = {
  parsePayload(payload: unknown, entityId: string): WeightHistorySyncPayload;
  toPayload(record: WeightHistoryRecord): ReturnType<typeof toWeightHistoryPayload>;
  toOperationDto(record: WeightHistoryRecord, operationType?: SyncOperationDto['operationType'], status?: SyncOperationDto['status'], idempotencyKey?: string): SyncOperationDto;
};

export const createWeightHistoryService = (): WeightHistoryService => ({
  parsePayload(payload: unknown, entityId: string) {
    return normalizeWeightHistoryInput(payload, entityId);
  },
  toPayload(record: WeightHistoryRecord) {
    return toWeightHistoryPayload(record);
  },
  toOperationDto(record: WeightHistoryRecord, operationType, status, idempotencyKey) {
    return toWeightHistoryOperationDto(record, operationType, status, idempotencyKey);
  },
});
