import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  DeterministicMemoryObjectStorageProvider,
  type PrivateStoredObject,
} from '../src/modules/object-storage/index.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import {
  createDataAccessExportArtifactLifecycle,
  issueDataAccessExportDownloadGrant,
  revokeDataAccessExportDownloadGrant,
} from '../src/privacy/data-access-export-delivery-contract.js';
import { deliverDataAccessExportArtifact } from '../src/privacy/data-access-export-delivery.js';
import { storeDataAccessExportArtifact } from '../src/privacy/data-access-export-storage.js';

const USER_ID = '2f0b02d7-531d-4d18-b8ca-b536b7fd99f4';
const OTHER_USER_ID = 'af3413ab-dfd9-427c-a925-fec081b54dd4';
const ARTIFACT_REFERENCE = '239f10b1-1cf7-4b0c-8723-abdfa4db3e08';
const NOW = new Date('2026-08-08T12:00:00.000Z');

const createArtifact = (): DataAccessExportJsonArtifact => {
  const bytes = Buffer.from('{"export":"private"}', 'utf8');
  return {
    artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
    mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
    filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
    byteLength: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
  };
};

class CountingProvider extends DeterministicMemoryObjectStorageProvider {
  reads = 0;
  corruptReads = false;

  override async getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null> {
    this.reads += 1;
    const stored = await super.getPrivateObject(objectKey, maxBytes);
    if (!stored || !this.corruptReads) return stored;
    const body = Buffer.from(stored.body);
    body[0] = body[0] === 0 ? 1 : body[0] - 1;
    return { metadata: stored.metadata, body };
  }
}

const prepareStoredArtifact = async (provider: CountingProvider) => {
  const artifact = createArtifact();
  const lifecycle = createDataAccessExportArtifactLifecycle({
    userId: USER_ID,
    requestReference: 'delivery-request',
    artifact,
    now: NOW,
    artifactReference: ARTIFACT_REFERENCE,
  });
  if (!lifecycle) throw new Error('Test lifecycle was invalid');

  const stored = await storeDataAccessExportArtifact({
    storage: provider,
    lifecycle,
    artifact,
    now: new Date(NOW.getTime() + 1_000),
  });
  if (stored.status !== 'stored') throw new Error('Test storage failed');

  const issued = issueDataAccessExportDownloadGrant({
    lifecycle: stored.lifecycle,
    authenticatedUserId: USER_ID,
    now: new Date(NOW.getTime() + 2_000),
  });
  if (!issued) throw new Error('Test grant failed');

  return { artifact, lifecycle: stored.lifecycle, issued };
};

describe('data-access export owner-gated delivery', () => {
  it('returns verified bytes only for the authenticated owner with a matching grant', async () => {
    const provider = new CountingProvider();
    const prepared = await prepareStoredArtifact(provider);
    const readsBeforeDelivery = provider.reads;

    const result = await deliverDataAccessExportArtifact({
      storage: provider,
      lifecycle: prepared.lifecycle,
      grant: prepared.issued.persistence,
      authenticatedUserId: USER_ID,
      token: prepared.issued.token,
      now: new Date(NOW.getTime() + 3_000),
    });

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.filename).toBe(DATA_ACCESS_EXPORT_ARTIFACT_FILENAME);
    expect(result.mediaType).toBe(DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE);
    expect(result.byteLength).toBe(prepared.artifact.byteLength);
    expect(result.sha256).toBe(prepared.artifact.sha256);
    expect(result.body.equals(prepared.artifact.bytes)).toBe(true);
    expect(provider.reads).toBe(readsBeforeDelivery + 1);
    expect(result).not.toHaveProperty('url');
  });

  it('blocks a valid token used under another authenticated account before storage is read', async () => {
    const provider = new CountingProvider();
    const prepared = await prepareStoredArtifact(provider);
    const readsBeforeDelivery = provider.reads;

    const result = await deliverDataAccessExportArtifact({
      storage: provider,
      lifecycle: prepared.lifecycle,
      grant: prepared.issued.persistence,
      authenticatedUserId: OTHER_USER_ID,
      token: prepared.issued.token,
      now: new Date(NOW.getTime() + 3_000),
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'delivery_not_authorized',
    });
    expect(provider.reads).toBe(readsBeforeDelivery);
  });

  it('blocks wrong and revoked grants before storage is read', async () => {
    const provider = new CountingProvider();
    const prepared = await prepareStoredArtifact(provider);
    const readsBeforeDelivery = provider.reads;

    expect(
      await deliverDataAccessExportArtifact({
        storage: provider,
        lifecycle: prepared.lifecycle,
        grant: prepared.issued.persistence,
        authenticatedUserId: USER_ID,
        token: 'wrong-token',
        now: new Date(NOW.getTime() + 3_000),
      }),
    ).toEqual({ status: 'blocked', code: 'delivery_not_authorized' });

    const revoked = revokeDataAccessExportDownloadGrant(
      prepared.issued.persistence,
      new Date(NOW.getTime() + 3_000),
    );
    expect(
      await deliverDataAccessExportArtifact({
        storage: provider,
        lifecycle: prepared.lifecycle,
        grant: revoked,
        authenticatedUserId: USER_ID,
        token: prepared.issued.token,
        now: new Date(NOW.getTime() + 4_000),
      }),
    ).toEqual({ status: 'blocked', code: 'delivery_not_authorized' });

    expect(provider.reads).toBe(readsBeforeDelivery);
  });

  it('maps read-time corruption to a bounded integrity failure with no body', async () => {
    const provider = new CountingProvider();
    const prepared = await prepareStoredArtifact(provider);
    provider.corruptReads = true;

    const result = await deliverDataAccessExportArtifact({
      storage: provider,
      lifecycle: prepared.lifecycle,
      grant: prepared.issued.persistence,
      authenticatedUserId: USER_ID,
      token: prepared.issued.token,
      now: new Date(NOW.getTime() + 3_000),
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'delivery_integrity_unavailable',
    });
    expect(result).not.toHaveProperty('body');
  });
});
