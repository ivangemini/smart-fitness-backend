import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';

const { createRepositoryLayerMock } = vi.hoisted(() => ({
  createRepositoryLayerMock: vi.fn(),
}));

vi.mock('../../repositories/index.js', () => ({
  createRepositoryLayer: createRepositoryLayerMock,
}));

import { createSyncService } from './sync-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';
const now = new Date('2026-07-22T10:00:00.000Z');

const makeOperationRow = (overrides: Record<string, unknown> = {}) => ({
  id: '44444444-4444-4444-8444-444444444444',
  userId,
  deviceId,
  entityType: 'weightHistory',
  entityId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 4n,
  revision: 11n,
  payload: {
    id: entityId,
    weight: 70,
    recordedAt: now.toISOString(),
  },
  error: null,
  idempotencyKey: 'queue:weightHistory:entry:update:unique',
  appliedAt: now,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: null,
  ...overrides,
});

const makeConflictRow = (overrides: Record<string, unknown> = {}) => ({
  id: '55555555-5555-4555-8555-555555555555',
  userId,
  deviceId,
  entityType: 'weightHistory',
  entityId,
  conflictType: 'revision_mismatch',
  status: 'pending',
  baseRevision: 4n,
  localRevision: 4n,
  remoteRevision: 8n,
  localPayload: { id: entityId, weight: 71 },
  remotePayload: { id: entityId, weight: 70 },
  resolvedPayload: null,
  resolutionStrategy: 'server_wins',
  reason: 'Entity base revision does not match the latest server revision',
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
  deviceId,
  clientRevision: 5,
  operations: [
    {
      entityType: 'weightHistory',
      entityId,
      operationType: 'upsert' as const,
      baseRevision: 4,
      idempotencyKey: 'queue:weightHistory:entry:update:unique',
      payload: {
        id: entityId,
        weight: 71,
        recordedAt: now.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    },
  ],
};

type RepositoryMocks = {
  createOperation: ReturnType<typeof vi.fn>;
  createConflict: ReturnType<typeof vi.fn>;
  upsertWeight: ReturnType<typeof vi.fn>;
  latestRevision: bigint;
};

const installRepositories = ({
  createOperation,
  createConflict,
  upsertWeight,
  latestRevision,
}: RepositoryMocks) => {
  const layer: Record<string, unknown> = {
    devices: {
      getById: vi.fn(async () => ({ id: deviceId, userId })),
    },
    sync: {
      getServerRevision: vi.fn(async () => 10n),
      findOperationByIdempotencyKey: vi.fn(async () => null),
      getLatestAppliedOperationForEntity: vi.fn(async () =>
        makeOperationRow({ revision: latestRevision }),
      ),
      createOperation,
      createConflict,
    },
    weightHistory: {
      getById: vi.fn(async () => ({ id: entityId, userId })),
      upsert: upsertWeight,
      softDelete: vi.fn(),
    },
  };

  layer.runInTransaction = vi.fn(async (operation: (repositories: unknown) => unknown) =>
    operation(layer),
  );
  createRepositoryLayerMock.mockReturnValue(layer);
};

describe('sync revision conflict policy', () => {
  beforeEach(() => {
    createRepositoryLayerMock.mockReset();
  });

  it('materializes an update when the entity base revision matches', async () => {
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
    const upsertWeight = vi.fn(async () => ({ id: entityId, userId }));

    installRepositories({
      createOperation,
      createConflict,
      upsertWeight,
      latestRevision: 4n,
    });

    const service = createSyncService({} as Database);
    const result = await service.push(userId, pushInput);

    expect(upsertWeight).toHaveBeenCalledWith(
      expect.objectContaining({
        id: entityId,
        userId,
        value: 71,
        unit: 'kg',
        revision: 11,
      }),
    );
    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'applied', baseRevision: 4, revision: 11 }),
    );
    expect(createConflict).not.toHaveBeenCalled();
    expect(result.conflicts).toEqual([]);
  });

  it('does not materialize stale data and creates a conflict', async () => {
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
    const upsertWeight = vi.fn();

    installRepositories({
      createOperation,
      createConflict,
      upsertWeight,
      latestRevision: 8n,
    });

    const service = createSyncService({} as Database);
    const result = await service.push(userId, pushInput);

    expect(upsertWeight).not.toHaveBeenCalled();
    expect(createOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'conflict',
        error: expect.objectContaining({ remoteRevision: 8 }),
      }),
    );
    expect(createConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        baseRevision: 4,
        remoteRevision: 8,
      }),
    );
    expect(result.conflicts).toHaveLength(1);
  });
});
