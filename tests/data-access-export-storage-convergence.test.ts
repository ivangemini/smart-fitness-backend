import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type {
  PrivateObjectMetadata,
  PrivateObjectStorageProvider,
  PrivateStoredObject,
} from '../src/modules/object-storage/index.js';
import type { DataAccessExportProjectionLoaders } from '../src/privacy/data-access-export-assembly.js';
import { createDataAccessExportRequestIdentity } from '../src/privacy/data-access-export-audit.js';
import type { DataAccessExportArtifactLifecycle } from '../src/privacy/data-access-export-delivery-contract.js';
import {
  convergeCommittedDataAccessExportStorage,
  type DataAccessExportConvergenceStore,
} from '../src/privacy/data-access-export-storage-convergence.js';
import type { DataAccessExportArtifactRow } from '../src/schema/data-access-export-delivery.js';
import type { DataAccessExportRequestRow } from '../src/schema/data-access-export-requests.js';

const USER_ID = randomUUID();
const REQUEST_ID = randomUUID();
const REQUEST_REFERENCE = `export-${randomUUID()}`;
const NOW = new Date('2026-08-08T17:00:00.000Z');

const requestIdentity = createDataAccessExportRequestIdentity({
  userId: USER_ID,
  request: {
    schemaVersion: 1,
    format: 'json_v1',
    surfaceIds: ['profile_and_account_metadata'],
  },
});
if (!requestIdentity) throw new Error('Request fixture identity failed');

const requestRow: DataAccessExportRequestRow = {
  id: REQUEST_ID,
  userId: USER_ID,
  requestReference: REQUEST_REFERENCE,
  auditSchemaVersion: 1,
  preparationSchemaVersion: 1,
  format: 'json_v1',
  surfaceIds: ['profile_and_account_metadata'],
  requestFingerprint: requestIdentity.requestFingerprint,
  idempotencyKeyHash: null,
  identityReverifiedAt: new Date(NOW.getTime() - 1_000),
  createdAt: NOW,
};

const profileProjection = (displayName = 'Convergence User') => ({
  schemaVersion: 1 as const,
  surfaceId: 'profile_and_account_metadata' as const,
  account: {
    email: 'convergence@example.test',
    displayName,
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  },
  devices: [],
  fitnessProfile: null,
});

const createLoaders = (displayName = 'Convergence User') =>
  ({
    profile_and_account_metadata: vi
      .fn()
      .mockResolvedValue(profileProjection(displayName)),
  }) satisfies DataAccessExportProjectionLoaders;

const rowFromLifecycle = (
  lifecycle: DataAccessExportArtifactLifecycle,
): DataAccessExportArtifactRow => ({
  id: randomUUID(),
  artifactReference: lifecycle.artifactReference,
  userId: lifecycle.userId,
  requestId: REQUEST_ID,
  deliverySchemaVersion: lifecycle.deliverySchemaVersion,
  objectKey: lifecycle.objectKey,
  filename: lifecycle.filename,
  mediaType: lifecycle.mediaType,
  byteLength: lifecycle.byteLength,
  sha256: lifecycle.sha256,
  state: lifecycle.state,
  failureCode: lifecycle.failureCode,
  stateVersion: 1,
  createdAt: new Date(lifecycle.createdAt),
  expiresAt: new Date(lifecycle.expiresAt),
  availableAt: lifecycle.availableAt ? new Date(lifecycle.availableAt) : null,
  revokedAt: lifecycle.revokedAt ? new Date(lifecycle.revokedAt) : null,
  failedAt: lifecycle.failedAt ? new Date(lifecycle.failedAt) : null,
  deletedAt: lifecycle.deletedAt ? new Date(lifecycle.deletedAt) : null,
  updatedAt: new Date(lifecycle.createdAt),
});

const availableRow = (
  row: DataAccessExportArtifactRow,
): DataAccessExportArtifactRow => ({
  ...row,
  state: 'available',
  stateVersion: row.stateVersion + 1,
  availableAt: NOW,
  updatedAt: NOW,
});

type HarnessOptions = {
  existingRow?: DataAccessExportArtifactRow | null;
  existingBody?: Buffer | null;
  getUnavailable?: boolean;
  putStoresThenThrowsOnce?: boolean;
  putThrowsBeforeStoreOnce?: boolean;
  createStoresThenThrowsOnce?: boolean;
  markStoresThenThrowsOnce?: boolean;
  failStoresThenThrowsOnce?: boolean;
  failThrowsBeforeStoreOnce?: boolean;
};

const createHarness = (options: HarnessOptions = {}) => {
  let row = options.existingRow ?? null;
  const objects = new Map<string, Buffer>();
  if (
    row &&
    options.existingBody !== undefined &&
    options.existingBody !== null
  ) {
    objects.set(row.objectKey, options.existingBody);
  }
  let putThrowsAfterStore = options.putStoresThenThrowsOnce ?? false;
  let putThrowsBeforeStore = options.putThrowsBeforeStoreOnce ?? false;
  let createThrows = options.createStoresThenThrowsOnce ?? false;
  let markThrows = options.markStoresThenThrowsOnce ?? false;
  let failThrowsAfterStore = options.failStoresThenThrowsOnce ?? false;
  let failThrowsBeforeStore = options.failThrowsBeforeStoreOnce ?? false;

  const requests = {
    getOwnedByRequestReference: vi.fn().mockResolvedValue(requestRow),
  };

  const store: DataAccessExportConvergenceStore = {
    getOwnedArtifactByRequestReference: vi.fn(async () => row),
    getOwnedArtifact: vi.fn(async (_userId, artifactReference) =>
      row?.artifactReference === artifactReference ? row : null,
    ),
    createOrReplayArtifact: vi.fn(async (lifecycle) => {
      if (!row) row = rowFromLifecycle(lifecycle);
      if (createThrows) {
        createThrows = false;
        throw new Error('committed response lost');
      }
      return {
        status:
          row.artifactReference === lifecycle.artifactReference
            ? 'created'
            : 'replay',
        row,
      } as const;
    }),
    markArtifactAvailable: vi.fn(
      async (_userId, artifactReference, stateVersion) => {
        if (
          !row ||
          row.artifactReference !== artifactReference ||
          row.state !== 'pending_storage' ||
          row.stateVersion !== stateVersion
        ) {
          return null;
        }
        row = availableRow(row);
        if (markThrows) {
          markThrows = false;
          throw new Error('availability response lost');
        }
        return row;
      },
    ),
    failPendingArtifact: vi.fn(
      async (_userId, artifactReference, stateVersion, failureCode, at) => {
        if (failThrowsBeforeStore) {
          failThrowsBeforeStore = false;
          throw new Error('failure persistence unavailable');
        }
        if (
          !row ||
          row.artifactReference !== artifactReference ||
          row.state !== 'pending_storage' ||
          row.stateVersion !== stateVersion
        ) {
          return null;
        }
        row = {
          ...row,
          state: 'failed',
          failureCode,
          failedAt: at,
          stateVersion: row.stateVersion + 1,
          updatedAt: at,
        };
        if (failThrowsAfterStore) {
          failThrowsAfterStore = false;
          throw new Error('failure response lost');
        }
        return row;
      },
    ),
  };

  const storage: PrivateObjectStorageProvider = {
    createSignedPrivateUpload: vi.fn(),
    headPrivateObject: vi.fn(),
    deletePrivateObject: vi.fn(),
    putPrivateObject: vi.fn(
      async ({ objectKey, contentType, body, createdAt }) => {
        if (putThrowsBeforeStore) {
          putThrowsBeforeStore = false;
          throw new Error('storage rejected write');
        }
        objects.set(objectKey, Buffer.from(body));
        if (putThrowsAfterStore) {
          putThrowsAfterStore = false;
          throw new Error('storage response lost');
        }
        return {
          objectKey,
          contentType,
          contentLength: body.byteLength,
          etag: 'synthetic-etag',
          createdAt: createdAt ?? NOW,
        } satisfies PrivateObjectMetadata;
      },
    ),
    getPrivateObject: vi.fn(async (objectKey) => {
      if (options.getUnavailable) throw new Error('storage unavailable');
      const body = objects.get(objectKey);
      if (!body) return null;
      return {
        metadata: {
          objectKey,
          contentType: 'application/json',
          contentLength: body.byteLength,
          etag: 'synthetic-etag',
          createdAt: NOW,
        },
        body: Buffer.from(body),
      } satisfies PrivateStoredObject;
    }),
  };

  return {
    requests,
    store,
    storage,
    getRow: () => row,
    getObject: (key: string) => objects.get(key),
  };
};

const run = (
  harness: ReturnType<typeof createHarness>,
  loaders = createLoaders(),
  now: Date = NOW,
) =>
  convergeCommittedDataAccessExportStorage({
    authenticatedUserId: USER_ID,
    requestReference: REQUEST_REFERENCE,
    requests: harness.requests,
    loaders,
    store: harness.store,
    storage: harness.storage,
    now: () => now,
    retentionMs: 60 * 60 * 1000,
  });

describe('data-access export storage convergence', () => {
  it('creates, stores, verifies and marks one pending artifact available', async () => {
    const harness = createHarness();

    const result = await run(harness);

    expect(result.status).toBe('available');
    expect(harness.getRow()?.state).toBe('available');
    expect(harness.storage.putPrivateObject).toHaveBeenCalledTimes(1);
    expect(harness.storage.getPrivateObject).toHaveBeenCalledTimes(2);
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
    const row = harness.getRow()!;
    expect(harness.getObject(row.objectKey)?.byteLength).toBe(row.byteLength);
  });

  it('recovers a committed PUT after its response is lost in the same invocation', async () => {
    const harness = createHarness({ putStoresThenThrowsOnce: true });

    const result = await run(harness);

    expect(result.status).toBe('available');
    expect(harness.getRow()?.state).toBe('available');
    expect(harness.storage.putPrivateObject).toHaveBeenCalledTimes(1);
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('keeps the artifact pending when a failed PUT leaves no matching object', async () => {
    const harness = createHarness({ putThrowsBeforeStoreOnce: true });

    await expect(run(harness)).resolves.toEqual({
      status: 'blocked',
      code: 'storage_outcome_unknown',
      retryable: true,
    });
    expect(harness.getRow()?.state).toBe('pending_storage');
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();

    const retry = await run(harness);
    expect(retry.status).toBe('available');
    expect(harness.storage.putPrivateObject).toHaveBeenCalledTimes(2);
  });

  it('recovers a committed artifact row when create response is lost', async () => {
    const harness = createHarness({ createStoresThenThrowsOnce: true });

    const result = await run(harness);

    expect(result.status).toBe('available');
    expect(harness.store.createOrReplayArtifact).toHaveBeenCalledTimes(1);
    expect(
      harness.store.getOwnedArtifactByRequestReference,
    ).toHaveBeenCalledTimes(2);
  });

  it('recovers an available CAS transition when its response is lost', async () => {
    const harness = createHarness({ markStoresThenThrowsOnce: true });

    const result = await run(harness);

    expect(result.status).toBe('available');
    expect(harness.getRow()?.state).toBe('available');
    expect(harness.store.getOwnedArtifact).toHaveBeenCalledTimes(1);
  });

  it('finalizes matching pending private bytes without rebuilding after source data changes', async () => {
    const seed = createHarness();
    await run(seed);
    const row = seed.getRow()!;
    const body = seed.getObject(row.objectKey)!;
    const harness = createHarness({
      existingRow: {
        ...row,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      existingBody: body,
    });
    harness.requests.getOwnedByRequestReference.mockRejectedValue(
      new Error('builder must not run once frozen bytes already exist'),
    );
    const loaders = createLoaders('Changed After Storage Commit');

    const result = await run(harness, loaders);

    expect(result.status).toBe('available');
    expect(harness.getRow()?.state).toBe('available');
    expect(harness.requests.getOwnedByRequestReference).not.toHaveBeenCalled();
    expect(loaders.profile_and_account_metadata).not.toHaveBeenCalled();
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('never overwrites or deletes mismatched existing private bytes', async () => {
    const seed = createHarness();
    const first = await run(seed);
    expect(first.status).toBe('available');
    const row = seed.getRow()!;
    const mismatch = Buffer.from('{"unknown":"bytes"}', 'utf8');
    const harness = createHarness({
      existingRow: {
        ...row,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      existingBody: mismatch,
    });

    const result = await run(harness);

    expect(result).toEqual({
      status: 'blocked',
      code: 'storage_integrity_mismatch',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'storage_integrity_mismatch',
      failedAt: NOW,
    });
    expect(harness.store.failPendingArtifact).toHaveBeenCalledTimes(1);
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('does not write when the storage preflight is unavailable', async () => {
    const seed = createHarness();
    await run(seed);
    const row = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...row,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      getUnavailable: true,
    });

    await expect(run(harness)).resolves.toEqual({
      status: 'blocked',
      code: 'storage_unavailable',
      retryable: true,
    });
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('replays an already available artifact without rebuilding or rewriting', async () => {
    const seed = createHarness();
    await run(seed);
    const row = seed.getRow()!;
    const body = seed.getObject(row.objectKey)!;
    const harness = createHarness({ existingRow: row, existingBody: body });
    harness.requests.getOwnedByRequestReference.mockRejectedValue(
      new Error('builder must not run'),
    );
    const loaders = createLoaders();

    const result = await run(harness, loaders);

    expect(result.status).toBe('available');
    expect(harness.requests.getOwnedByRequestReference).not.toHaveBeenCalled();
    expect(loaders.profile_and_account_metadata).not.toHaveBeenCalled();
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
  });

  it('does not regenerate terminal or expired artifacts', async () => {
    const seed = createHarness();
    await run(seed);
    const base = seed.getRow()!;

    for (const row of [
      {
        ...base,
        state: 'revoked' as const,
        revokedAt: NOW,
        availableAt: null,
      },
      {
        ...base,
        state: 'failed' as const,
        failedAt: NOW,
        failureCode: 'storage_integrity_mismatch' as const,
        availableAt: null,
      },
      {
        ...base,
        state: 'deleted' as const,
        deletedAt: NOW,
        availableAt: null,
      },
    ]) {
      const harness = createHarness({ existingRow: row });
      await expect(run(harness)).resolves.toEqual({
        status: 'blocked',
        code: 'artifact_terminal',
        retryable: false,
      });
      expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    }

    const expiredCreatedAt = new Date(NOW.getTime() - 2 * 60 * 60 * 1000);
    const expired = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
        createdAt: expiredCreatedAt,
        expiresAt: new Date(NOW.getTime() - 1),
        updatedAt: expiredCreatedAt,
      },
    });
    await expect(run(expired)).resolves.toEqual({
      status: 'blocked',
      code: 'artifact_expired',
      retryable: false,
    });
    expect(expired.storage.putPrivateObject).not.toHaveBeenCalled();
  });

  it('blocks a pending replay when current projection bytes no longer match durable hash', async () => {
    const seed = createHarness();
    const first = await run(seed);
    expect(first.status).toBe('available');
    const base = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
    });

    const result = await run(harness, createLoaders('Changed After Commit'));

    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_generation_drift',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    expect(harness.store.failPendingArtifact).toHaveBeenCalledTimes(1);
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('recovers a committed terminal failure when its CAS response is lost', async () => {
    const seed = createHarness();
    await run(seed);
    const base = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      failStoresThenThrowsOnce: true,
    });

    await expect(
      run(harness, createLoaders('Changed After Frozen Commit')),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'artifact_generation_drift',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    expect(harness.store.getOwnedArtifact).toHaveBeenCalledTimes(1);
  });

  it('keeps terminal failure persistence unresolved when the failure CAS is unavailable', async () => {
    const seed = createHarness();
    await run(seed);
    const base = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      failThrowsBeforeStoreOnce: true,
    });

    await expect(
      run(harness, createLoaders('Changed Without Durable Failure')),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    });
    expect(harness.getRow()?.state).toBe('pending_storage');
  });
});
