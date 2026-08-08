import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  DeterministicMemoryObjectStorageProvider,
  type PrivateObjectMetadata,
  type PrivateStoredObject,
  type PutPrivateObjectInput,
} from '../src/modules/object-storage/index.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import {
  createDataAccessExportArtifactLifecycle,
  revokeDataAccessExportArtifact,
} from '../src/privacy/data-access-export-delivery-contract.js';
import {
  deleteDataAccessExportArtifact,
  readDataAccessExportArtifact,
  storeDataAccessExportArtifact,
} from '../src/privacy/data-access-export-storage.js';

const USER_ID = '2f0b02d7-531d-4d18-b8ca-b536b7fd99f4';
const REQUEST_REFERENCE = 'private-storage-request-reference';
const ARTIFACT_REFERENCE = '239f10b1-1cf7-4b0c-8723-abdfa4db3e08';
const CREATED_AT = new Date('2026-08-08T11:30:00.000Z');

const createArtifact = (): DataAccessExportJsonArtifact => {
  const bytes = Buffer.from(
    JSON.stringify({ schemaVersion: 1, surfaces: ['profile'] }),
    'utf8',
  );
  return {
    artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
    mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
    filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
    byteLength: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
  };
};

const createLifecycle = (artifact = createArtifact()) => {
  const lifecycle = createDataAccessExportArtifactLifecycle({
    userId: USER_ID,
    requestReference: REQUEST_REFERENCE,
    artifact,
    now: CREATED_AT,
    artifactReference: ARTIFACT_REFERENCE,
  });
  if (!lifecycle) throw new Error('Test lifecycle was invalid');
  return lifecycle;
};

class ToggleCorruptReadProvider extends DeterministicMemoryObjectStorageProvider {
  corruptReads = false;

  override async getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null> {
    const stored = await super.getPrivateObject(objectKey, maxBytes);
    if (!stored || !this.corruptReads) return stored;
    const body = Buffer.from(stored.body);
    body[0] = body[0] === 0 ? 1 : body[0] - 1;
    return { metadata: stored.metadata, body };
  }
}

class MismatchedMetadataProvider extends DeterministicMemoryObjectStorageProvider {
  override async putPrivateObject(
    input: PutPrivateObjectInput,
  ): Promise<PrivateObjectMetadata> {
    const metadata = await super.putPrivateObject(input);
    return { ...metadata, contentLength: metadata.contentLength + 1 };
  }
}

class CorruptReadCleanupFailureProvider extends ToggleCorruptReadProvider {
  override async deletePrivateObject(): Promise<void> {
    throw new Error('simulated cleanup failure');
  }
}

describe('data-access export private storage boundary', () => {
  it('stores only under the private export namespace and verifies exact bytes before availability', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const artifact = createArtifact();
    const lifecycle = createLifecycle(artifact);

    const result = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle,
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });

    expect(result.status).toBe('stored');
    if (result.status !== 'stored') return;

    expect(result.lifecycle.state).toBe('available');
    expect(result.lifecycle.objectKey).toBe(
      `private/data-access-export/v1/${ARTIFACT_REFERENCE}.json`,
    );
    expect(result.lifecycle.objectKey).not.toContain(USER_ID);
    expect(result.lifecycle.objectKey).not.toContain(REQUEST_REFERENCE);
    expect(result.storage).toEqual({
      objectKey: result.lifecycle.objectKey,
      contentType: 'application/json',
      contentLength: artifact.byteLength,
      sha256: artifact.sha256,
      storedAt: new Date(CREATED_AT.getTime() + 1_000).toISOString(),
    });
    expect(result.storage).not.toHaveProperty('url');
    expect(provider.hasPrivateObject(result.lifecycle.objectKey)).toBe(true);
  });

  it('reads an available artifact only after exact length and SHA-256 verification', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const artifact = createArtifact();
    const stored = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle: createLifecycle(artifact),
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });
    expect(stored.status).toBe('stored');
    if (stored.status !== 'stored') return;

    const result = await readDataAccessExportArtifact({
      storage: provider,
      lifecycle: stored.lifecycle,
      now: new Date(CREATED_AT.getTime() + 2_000),
    });

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.body.equals(artifact.bytes)).toBe(true);
    expect(result.storage.sha256).toBe(artifact.sha256);
    expect(result.storage.contentLength).toBe(artifact.byteLength);
  });

  it('deletes a stored artifact and keeps deletion idempotent at the lifecycle boundary', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const artifact = createArtifact();
    const stored = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle: createLifecycle(artifact),
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });
    if (stored.status !== 'stored') throw new Error('Test storage failed');

    const revoked = revokeDataAccessExportArtifact(
      stored.lifecycle,
      new Date(CREATED_AT.getTime() + 2_000),
    );
    if (!revoked) throw new Error('Test revoke failed');

    const first = await deleteDataAccessExportArtifact({
      storage: provider,
      lifecycle: revoked,
      now: new Date(CREATED_AT.getTime() + 3_000),
    });
    expect(first.status).toBe('deleted');
    if (first.status !== 'deleted') return;
    expect(first.lifecycle.state).toBe('deleted');
    expect(provider.hasPrivateObject(revoked.objectKey)).toBe(false);

    const second = await deleteDataAccessExportArtifact({
      storage: provider,
      lifecycle: first.lifecycle,
      now: new Date(CREATED_AT.getTime() + 4_000),
    });
    expect(second).toEqual({ status: 'deleted', lifecycle: first.lifecycle });
  });

  it('fails before storage when artifact bytes no longer match lifecycle integrity metadata', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const artifact = createArtifact();
    const lifecycle = createLifecycle(artifact);
    const changedBytes = Buffer.from(artifact.bytes);
    changedBytes[0] = changedBytes[0] - 1;

    const result = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle,
      artifact: { ...artifact, bytes: changedBytes },
      now: new Date(CREATED_AT.getTime() + 1_000),
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'storage_contract_mismatch',
      lifecycle,
    });
    expect(provider.hasPrivateObject(lifecycle.objectKey)).toBe(false);
  });

  it('cleans up and fails closed when provider metadata contradicts the artifact contract', async () => {
    const provider = new MismatchedMetadataProvider();
    const artifact = createArtifact();
    const lifecycle = createLifecycle(artifact);

    const result = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle,
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });

    expect(result.status).toBe('blocked');
    if (result.status !== 'blocked') return;
    expect(result.code).toBe('storage_integrity_mismatch');
    expect(result.lifecycle).toMatchObject({
      state: 'failed',
      failureCode: 'storage_integrity_mismatch',
    });
    expect(provider.hasPrivateObject(lifecycle.objectKey)).toBe(false);
    expect(provider.deletedObjectKeys).toContain(lifecycle.objectKey);
  });

  it('cleans up and fails closed when read-back bytes do not match the expected digest', async () => {
    const provider = new ToggleCorruptReadProvider();
    provider.corruptReads = true;
    const artifact = createArtifact();
    const lifecycle = createLifecycle(artifact);

    const result = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle,
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });

    expect(result.status).toBe('blocked');
    if (result.status !== 'blocked') return;
    expect(result.code).toBe('storage_integrity_mismatch');
    expect(result.lifecycle.state).toBe('failed');
    expect(provider.hasPrivateObject(lifecycle.objectKey)).toBe(false);
  });

  it('surfaces cleanup failure rather than claiming a mismatched object was removed', async () => {
    const provider = new CorruptReadCleanupFailureProvider();
    provider.corruptReads = true;
    const artifact = createArtifact();
    const lifecycle = createLifecycle(artifact);

    const result = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle,
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });

    expect(result.status).toBe('blocked');
    if (result.status !== 'blocked') return;
    expect(result.code).toBe('cleanup_failed');
    expect(result.lifecycle).toMatchObject({
      state: 'failed',
      failureCode: 'cleanup_failed',
    });
    expect(provider.hasPrivateObject(lifecycle.objectKey)).toBe(true);
  });

  it('detects corruption on later download reads and returns no body', async () => {
    const provider = new ToggleCorruptReadProvider();
    const artifact = createArtifact();
    const stored = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle: createLifecycle(artifact),
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });
    if (stored.status !== 'stored') throw new Error('Test storage failed');

    provider.corruptReads = true;
    const result = await readDataAccessExportArtifact({
      storage: provider,
      lifecycle: stored.lifecycle,
      now: new Date(CREATED_AT.getTime() + 2_000),
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'storage_integrity_mismatch',
    });
    expect(result).not.toHaveProperty('body');
  });

  it('does not read expired or revoked artifacts from storage', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const artifact = createArtifact();
    const stored = await storeDataAccessExportArtifact({
      storage: provider,
      lifecycle: createLifecycle(artifact),
      artifact,
      now: new Date(CREATED_AT.getTime() + 1_000),
    });
    if (stored.status !== 'stored') throw new Error('Test storage failed');

    const revoked = revokeDataAccessExportArtifact(
      stored.lifecycle,
      new Date(CREATED_AT.getTime() + 2_000),
    )!;
    expect(
      await readDataAccessExportArtifact({
        storage: provider,
        lifecycle: revoked,
        now: new Date(CREATED_AT.getTime() + 3_000),
      }),
    ).toEqual({ status: 'blocked', code: 'artifact_unavailable' });

    expect(
      await readDataAccessExportArtifact({
        storage: provider,
        lifecycle: stored.lifecycle,
        now: new Date(stored.lifecycle.expiresAt),
      }),
    ).toEqual({ status: 'blocked', code: 'artifact_unavailable' });
  });
});
