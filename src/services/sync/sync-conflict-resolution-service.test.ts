import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type { ConflictRow } from '../../schema/sync/conflicts.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import type { SyncConflictResolutionInput } from './sync-conflict-resolution-contract.js';

const { applyOperationMock, createRepositoryLayerMock, validateOperationMock } =
  vi.hoisted(() => ({
    applyOperationMock: vi.fn(),
    createRepositoryLayerMock: vi.fn(),
    validateOperationMock: vi.fn(),
  }));

vi.mock('../../repositories/index.js', () => ({
  createRepositoryLayer: createRepositoryLayerMock,
}));
vi.mock('./sync-operation-router.js', () => ({
  applyRoutedSyncEntityOperation: applyOperationMock,
  validateRoutedSyncEntityOperation: validateOperationMock,
}));

import { createSyncConflictResolutionService } from './sync-conflict-resolution-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';
const conflictId = '44444444-4444-4444-8444-444444444444';
const operationId = '55555555-5555-4555-8555-555555555555';
const detectedAt = new Date('2026-08-04T07:00:00.000Z');
const resolvedAt = new Date('2026-08-04T07:01:00.000Z');
const remotePayload = {
  id: entityId,
  weight: 70,
  recordedAt: '2026-08-03T10:00:00.000Z',
  createdAt: '2026-08-03T10:00:00.000Z',
  updatedAt: '2026-08-03T10:00:00.000Z',
};
const idempotencyKey = 'conflict:resolution:delete-vs-update:1';

const input: SyncConflictResolutionInput = {
  deviceId,
  conflictId,
  expectedConflictRevision: 11,
  expectedRemoteRevision: 8,
  choice: 'keep_local',
  idempotencyKey,
};

const requestHash = (value: SyncConflictResolutionInput): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: 'smart-fitness.sync-conflict-resolution.v1',
        deviceId: value.deviceId,
        conflictId: value.conflictId,
        expectedConflictRevision: value.expectedConflictRevision,
        expectedRemoteRevision: value.expectedRemoteRevision,
        choice: value.choice,
      }),
    )
    .digest('hex');

const conflictRow = (overrides: Partial<ConflictRow> = {}): ConflictRow => ({
  id: conflictId,
  userId,
  deviceId,
  entityType: 'weightHistory',
  entityId,
  conflictType: 'revision_mismatch',
  status: 'pending',
  baseRevision: 4n,
  localRevision: 4n,
  remoteRevision: 8n,
  localPayload: null,
  remotePayload,
  resolvedPayload: null,
  resolutionStrategy: 'server_wins',
  resolutionIdempotencyKey: null,
  resolutionRequestHash: null,
  resolvedByDeviceId: null,
  reason: 'Entity base revision does not match the latest server revision',
  detectedAt,
  resolvedAt: null,
  revision: 11n,
  createdAt: detectedAt,
  updatedAt: detectedAt,
  deletedAt: null,
  updatedBy: null,
  ...overrides,
});

const operationRow = (
  overrides: Partial<SyncOperationRow> = {},
): SyncOperationRow => ({
  id: operationId,
  userId,
  deviceId,
  entityType: 'weightHistory',
  entityId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 7n,
  revision: 8n,
  payload: remotePayload,
  error: null,
  idempotencyKey: 'remote:operation:8',
  appliedAt: detectedAt,
  createdAt: detectedAt,
  updatedAt: detectedAt,
  deletedAt: null,
  updatedBy: null,
  ...overrides,
});

const resolvedConflictRow = (
  value: SyncConflictResolutionInput,
  payload: Record<string, unknown> | null,
): ConflictRow =>
  conflictRow({
    status: 'resolved',
    resolvedPayload: payload,
    resolutionStrategy: value.choice,
    resolutionIdempotencyKey: value.idempotencyKey,
    resolutionRequestHash: requestHash(value),
    resolvedByDeviceId: value.deviceId,
    reason:
      value.choice === 'keep_local'
        ? 'User selected the local version'
        : 'User selected the remote version',
    resolvedAt,
    revision: 12n,
    updatedAt: resolvedAt,
  });

const resolutionOperationRow = (
  value: SyncConflictResolutionInput,
  payload: Record<string, unknown> | null,
): SyncOperationRow =>
  operationRow({
    operationType: payload === null ? 'delete' : 'upsert',
    baseRevision: BigInt(value.expectedRemoteRevision),
    revision: 12n,
    payload,
    idempotencyKey: value.idempotencyKey,
    appliedAt: resolvedAt,
    updatedAt: resolvedAt,
  });

type InstallOptions = {
  pendingConflict?: ConflictRow | null;
  latestOperation?: SyncOperationRow | null;
  resolvedByKey?: ConflictRow | null;
  existingOperation?: SyncOperationRow | null;
  replayResolvedByKey?: ConflictRow | null;
  replayOperation?: SyncOperationRow | null;
  resolvedConflict?: ConflictRow | null;
  createdOperation?: SyncOperationRow;
  deviceOwnerId?: string;
};

const installRepositories = ({
  pendingConflict = conflictRow(),
  latestOperation = operationRow(),
  resolvedByKey = null,
  existingOperation = null,
  replayResolvedByKey = null,
  replayOperation = null,
  resolvedConflict,
  createdOperation,
  deviceOwnerId = userId,
}: InstallOptions = {}) => {
  let resolvedLookupCount = 0;
  let operationLookupCount = 0;
  const getResolvedConflictByIdempotencyKey = vi.fn(async () => {
    resolvedLookupCount += 1;
    return resolvedLookupCount === 1 ? resolvedByKey : replayResolvedByKey;
  });
  const findOperationByIdempotencyKey = vi.fn(async () => {
    operationLookupCount += 1;
    return operationLookupCount === 1 ? existingOperation : replayOperation;
  });
  const createOperation = vi.fn(
    async (value: Record<string, unknown>) =>
      createdOperation ??
      resolutionOperationRow(
        input,
        (value.payload as Record<string, unknown> | null) ?? null,
      ),
  );
  const resolveOwnedConflict = vi.fn(async () =>
    resolvedConflict === undefined
      ? resolvedConflictRow(input, null)
      : resolvedConflict,
  );
  const sync = {
    getResolvedConflictByIdempotencyKey,
    findOperationByIdempotencyKey,
    lockUserRevision: vi.fn(async () => undefined),
    getOwnedConflictById: vi.fn(async () => pendingConflict),
    getLatestAppliedOperationForEntity: vi.fn(async () => latestOperation),
    getServerRevision: vi.fn(async () => 11n),
    createOperation,
    resolveOwnedConflict,
  };
  const layer: Record<string, unknown> = {
    devices: {
      getById: vi.fn(async () => ({ id: deviceId, userId: deviceOwnerId })),
    },
    sync,
  };
  layer.runInTransaction = vi.fn(
    async (operation: (repositories: unknown) => unknown) => operation(layer),
  );
  createRepositoryLayerMock.mockReturnValue(layer);
  return { layer, sync };
};

describe('sync conflict resolution service', () => {
  beforeEach(() => {
    applyOperationMock.mockReset();
    createRepositoryLayerMock.mockReset();
    validateOperationMock.mockReset();
  });

  it('applies a chosen local tombstone and publishes a new revision', async () => {
    const { sync } = installRepositories();

    const result = await createSyncConflictResolutionService(
      {} as Database,
    ).resolve(userId, input);

    expect(validateOperationMock).toHaveBeenCalledWith({
      entityType: 'weightHistory',
      entityId,
      operationType: 'delete',
      baseRevision: 8,
      idempotencyKey,
    });
    expect(applyOperationMock).toHaveBeenCalledWith(
      expect.any(Object),
      userId,
      deviceId,
      12,
      expect.objectContaining({ operationType: 'delete', baseRevision: 8 }),
      expect.any(Date),
    );
    expect(sync.createOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'weightHistory',
        entityId,
        operationType: 'delete',
        status: 'applied',
        baseRevision: 8,
        revision: 12,
        payload: null,
        idempotencyKey,
      }),
    );
    expect(sync.resolveOwnedConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        conflictId,
        expectedConflictRevision: 11,
        expectedRemoteRevision: 8,
        resolutionStrategy: 'keep_local',
        resolutionIdempotencyKey: idempotencyKey,
        resolutionRequestHash: expect.stringMatching(/^[0-9a-f]{64}$/u),
        resolvedByDeviceId: deviceId,
        revision: 12,
      }),
    );
    expect(result).toMatchObject({
      schemaVersion: 'smart-fitness.sync-conflict-resolution.v1',
      conflictId,
      status: 'resolved',
      choice: 'keep_local',
      revision: 12,
      resolvedPayload: null,
      duplicate: false,
    });
  });

  it('publishes keep-remote without reapplying domain state', async () => {
    const remoteInput = { ...input, choice: 'keep_remote' as const };
    const resolved = resolvedConflictRow(remoteInput, remotePayload);
    const created = resolutionOperationRow(remoteInput, remotePayload);
    const { sync } = installRepositories({
      resolvedConflict: resolved,
      createdOperation: created,
    });

    const result = await createSyncConflictResolutionService(
      {} as Database,
    ).resolve(userId, remoteInput);

    expect(applyOperationMock).not.toHaveBeenCalled();
    expect(sync.createOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        operationType: 'upsert',
        payload: remotePayload,
        baseRevision: 8,
        revision: 12,
      }),
    );
    expect(result).toMatchObject({
      choice: 'keep_remote',
      resolvedPayload: remotePayload,
      duplicate: false,
    });
  });

  it('rejects upsert-versus-upsert conflicts without a base payload', async () => {
    const { sync } = installRepositories({
      pendingConflict: conflictRow({
        localPayload: { ...remotePayload, weight: 71 },
      }),
    });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(
        userId,
        input,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_CONFLICT_NOT_USER_RESOLVABLE' });
    expect(sync.createOperation).not.toHaveBeenCalled();
    expect(applyOperationMock).not.toHaveBeenCalled();
  });

  it('rejects when the authoritative remote revision advanced', async () => {
    const { sync } = installRepositories({
      latestOperation: operationRow({ revision: 9n }),
    });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(
        userId,
        input,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_CONFLICT_STALE' });
    expect(sync.createOperation).not.toHaveBeenCalled();
  });

  it('returns a restart-safe idempotent replay', async () => {
    const resolved = resolvedConflictRow(input, null);
    const existing = resolutionOperationRow(input, null);
    const { layer, sync } = installRepositories({
      resolvedByKey: resolved,
      existingOperation: existing,
    });

    const result = await createSyncConflictResolutionService(
      {} as Database,
    ).resolve(userId, input);

    expect(result).toMatchObject({ duplicate: true, revision: 12 });
    expect(layer.runInTransaction).not.toHaveBeenCalled();
    expect(sync.createOperation).not.toHaveBeenCalled();
    expect(applyOperationMock).not.toHaveBeenCalled();
  });

  it('accepts the same replay after the user revision lock', async () => {
    const resolved = resolvedConflictRow(input, null);
    const existing = resolutionOperationRow(input, null);
    const { sync } = installRepositories({
      replayResolvedByKey: resolved,
      replayOperation: existing,
    });

    const result = await createSyncConflictResolutionService(
      {} as Database,
    ).resolve(userId, input);

    expect(result.duplicate).toBe(true);
    expect(sync.lockUserRevision).toHaveBeenCalledWith(userId);
    expect(sync.createOperation).not.toHaveBeenCalled();
  });

  it('rejects idempotency-key reuse with a different request hash', async () => {
    const resolved = resolvedConflictRow(input, null);
    resolved.resolutionRequestHash = 'f'.repeat(64);
    installRepositories({
      resolvedByKey: resolved,
      existingOperation: resolutionOperationRow(input, null),
    });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(
        userId,
        input,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_CONFLICT_IDEMPOTENCY_KEY_REUSE' });
  });

  it('rejects an already-resolved conflict under a new key', async () => {
    installRepositories({ pendingConflict: resolvedConflictRow(input, null) });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(userId, {
        ...input,
        idempotencyKey: 'conflict:resolution:new-key',
      }),
    ).rejects.toMatchObject({ code: 'SYNC_CONFLICT_ALREADY_RESOLVED' });
  });

  it('rejects a device owned by another account', async () => {
    const { layer } = installRepositories({
      deviceOwnerId: '99999999-9999-4999-8999-999999999999',
    });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(
        userId,
        input,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });
    expect(layer.runInTransaction).not.toHaveBeenCalled();
  });

  it('rejects a tombstone-versus-tombstone snapshot', async () => {
    installRepositories({
      pendingConflict: conflictRow({ localPayload: null, remotePayload: null }),
      latestOperation: operationRow({ operationType: 'delete', payload: null }),
    });

    await expect(
      createSyncConflictResolutionService({} as Database).resolve(
        userId,
        input,
      ),
    ).rejects.toMatchObject({ code: 'SYNC_CONFLICT_NOT_USER_RESOLVABLE' });
  });
});
