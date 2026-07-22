import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';

const { createRepositoryLayerMock } = vi.hoisted(() => ({
  createRepositoryLayerMock: vi.fn(),
}));

vi.mock('../../repositories/index.js', () => ({
  createRepositoryLayer: createRepositoryLayerMock,
}));

import { createSyncService } from './sync-service.js';

const now = new Date('2026-07-22T10:00:00.000Z');

const makeOperationRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'operation-row-id',
  userId: 'user-1',
  deviceId: 'device-1',
  entityType: 'weightHistory',
  entityId: 'weight-1',
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 4n,
  revision: 11n,
  payload: { id: 'weight-1', weight: 70 },
  error: null,
  idempotencyKey: 'queue:weightHistory:weight-1:update:unique',
  appliedAt: now,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: null,
  ...overrides,
});

const makeConflictRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'conflict-row-id',
  userId: 'user-1',
  deviceId: 'device-1',
  entityType: 'weightHistory',
  entityId: 'weight-1',
  conflictType: 'revision_mismatch',
  status: 'pending',
  baseRevision: 4n,
  localRevision: 4n,
  remoteRevision: 8n,
  localPayload: { id: 'weight-1', weight: 71 },
  remotePayload: { id: 'weight-1', weight: 70 },
  resolvedPayload: null,
  resolutionStrategy: 'server_wins',
  reason: 'Entity changed after the client revision',
  detectedAt: now,
  resolvedAt: null,
  revision: 11n,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: null,
  ...overrides,
});

const pushInput = {
  deviceId: 'device-1',
  clientRevision: 5,
  operations: [
    {
      entityType: 'weightHistory',
      entityId: 'weight-1',
      operationType: 'upsert' as const,
      baseRevision: 4,
      idempotencyKey: 'queue:weightHistory:weight-1:update:unique',
      payload: { id: 'weight-1', weight: 71 },
    },
  ],
};

describe('sync revision conflict policy', () => {
  beforeEach(() => {
    createRepositoryLayerMock.mockReset();
  });

  it('accepts an entity update when only unrelated global revisions changed', async () => {
    const createOperation = vi.fn(async (input: Record<string, unknown>) =>
      makeOperationRow({
        status: input.status,
        baseRevision: BigInt(input.baseRevision as number),
        revision: BigInt(input.revision as number),
        payload: input.payload,
        error: input.error,
        appliedAt: input.appliedAt,
      }),
    );
    const createConflict = vi.fn();

    createRepositoryLayerMock.mockReturnValue({
      devices: {
        getById: vi.fn(async () => ({ id: 'device-1', userId: 'user-1' })),
      },
      sync: {
        getServerRevision: vi.fn(async () => 10n),
        findOperationByIdempotencyKey: vi.fn(async () => null),
        getLatestAppliedOperationForEntity: vi.fn(async () =>
          makeOperationRow({ revision: 4n }),
        ),
        createOperation,
        createConflict,
      },
    });

    const service = createSyncService({} as Database);
    const result = await service.push('user-1', pushInput);

    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'applied', baseRevision: 4, revision: 11 }),
    );
    expect(createConflict).not.toHaveBeenCalled();
    expect(result.conflicts).toEqual([]);
    expect(result.revision).toBe(11);
  });

  it('creates a conflict when the same entity changed after clientRevision', async () => {
    const createOperation = vi.fn(async (input: Record<string, unknown>) =>
      makeOperationRow({
        status: input.status,
        baseRevision: BigInt(input.baseRevision as number),
        revision: BigInt(input.revision as number),
        payload: input.payload,
        error: input.error,
        appliedAt: input.appliedAt,
      }),
    );
    const createConflict = vi.fn(async (input: Record<string, unknown>) =>
      makeConflictRow({
        baseRevision: BigInt(input.baseRevision as number),
        localRevision: BigInt(input.localRevision as number),
        remoteRevision: BigInt(input.remoteRevision as number),
        localPayload: input.localPayload,
        remotePayload: input.remotePayload,
        revision: BigInt(input.revision as number),
      }),
    );

    createRepositoryLayerMock.mockReturnValue({
      devices: {
        getById: vi.fn(async () => ({ id: 'device-1', userId: 'user-1' })),
      },
      sync: {
        getServerRevision: vi.fn(async () => 10n),
        findOperationByIdempotencyKey: vi.fn(async () => null),
        getLatestAppliedOperationForEntity: vi.fn(async () =>
          makeOperationRow({ revision: 8n, payload: { id: 'weight-1', weight: 70 } }),
        ),
        createOperation,
        createConflict,
      },
    });

    const service = createSyncService({} as Database);
    const result = await service.push('user-1', pushInput);

    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'conflict',
        baseRevision: 4,
        error: expect.objectContaining({ remoteRevision: 8 }),
      }),
    );
    expect(createConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        baseRevision: 4,
        remoteRevision: 8,
        remotePayload: { id: 'weight-1', weight: 70 },
      }),
    );
    expect(result.conflicts).toHaveLength(1);
    expect(result.appliedOperations[0]?.status).toBe('conflict');
  });
});
