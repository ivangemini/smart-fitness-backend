import { createHash, randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  DataAccessExportDeliveryRuntimeService,
  type DataAccessExportRuntimeArtifactStore,
  type DataAccessExportRuntimeDeliveryStore,
} from '../src/privacy/data-access-export-delivery-runtime.js';
import { hashDataAccessExportDownloadGrantToken } from '../src/privacy/data-access-export-delivery-contract.js';
import type { OwnedDataAccessExportArtifactRecord } from '../src/repositories/data-access-export-runtime-repository.js';
import type { DataAccessExportDownloadGrantRow } from '../src/schema/data-access-export-delivery.js';

const USER_ID = randomUUID();
const OTHER_USER_ID = randomUUID();
const ARTIFACT_ID = randomUUID();
const ARTIFACT_REFERENCE = randomUUID();
const REQUEST_ID = randomUUID();
const REQUEST_REFERENCE = `export-${randomUUID()}`;
const NOW = new Date('2026-08-08T15:00:00.000Z');
const BODY = Buffer.from('{"schemaVersion":1,"runtime":true}', 'utf8');
const SHA256 = createHash('sha256').update(BODY).digest('hex');
const TOKEN = 'A'.repeat(43);

const createRecord = (
  input: {
    state?: OwnedDataAccessExportArtifactRecord['artifact']['state'];
    expiresAt?: Date;
    deliverySchemaVersion?: number;
    revokedAt?: Date | null;
  } = {},
): OwnedDataAccessExportArtifactRecord => {
  const state = input.state ?? 'available';
  return {
    requestReference: REQUEST_REFERENCE,
    artifact: {
      id: ARTIFACT_ID,
      artifactReference: ARTIFACT_REFERENCE,
      userId: USER_ID,
      requestId: REQUEST_ID,
      deliverySchemaVersion: input.deliverySchemaVersion ?? 1,
      objectKey: `private/data-access-export/v1/${ARTIFACT_REFERENCE}.json`,
      filename: 'smart-fitness-data-export.json',
      mediaType: 'application/json',
      byteLength: BODY.byteLength,
      sha256: SHA256,
      state,
      failureCode: null,
      stateVersion: 2,
      createdAt: new Date(NOW.getTime() - 60_000),
      expiresAt: input.expiresAt ?? new Date(NOW.getTime() + 10 * 60_000),
      availableAt:
        state === 'available' ? new Date(NOW.getTime() - 30_000) : null,
      revokedAt:
        input.revokedAt ??
        (state === 'revoked' ? new Date(NOW.getTime() - 1_000) : null),
      failedAt: state === 'failed' ? new Date(NOW.getTime() - 1_000) : null,
      deletedAt: state === 'deleted' ? new Date(NOW.getTime() - 1_000) : null,
      updatedAt: NOW,
    },
  };
};

const createGrantRow = (
  input: {
    token?: string;
    expiresAt?: Date;
    revokedAt?: Date | null;
    deliverySchemaVersion?: number;
  } = {},
): DataAccessExportDownloadGrantRow => {
  const token = input.token ?? TOKEN;
  return {
    id: randomUUID(),
    artifactId: ARTIFACT_ID,
    userId: USER_ID,
    deliverySchemaVersion: input.deliverySchemaVersion ?? 1,
    tokenHash: hashDataAccessExportDownloadGrantToken(
      ARTIFACT_REFERENCE,
      token,
    ),
    issuedAt: new Date(NOW.getTime() - 10_000),
    expiresAt: input.expiresAt ?? new Date(NOW.getTime() + 30_000),
    revokedAt: input.revokedAt ?? null,
    createdAt: new Date(NOW.getTime() - 10_000),
  };
};

const createStorage = (body = BODY): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn().mockResolvedValue({
    metadata: {
      objectKey: `private/data-access-export/v1/${ARTIFACT_REFERENCE}.json`,
      contentType: 'application/json',
      contentLength: body.byteLength,
      createdAt: new Date(NOW.getTime() - 30_000),
    },
    body,
  }),
  deletePrivateObject: vi.fn(),
});

const createStores = (
  record: OwnedDataAccessExportArtifactRecord | null = createRecord(),
  grantRow: DataAccessExportDownloadGrantRow | null = createGrantRow(),
) => {
  const artifacts: DataAccessExportRuntimeArtifactStore = {
    getOwnedArtifactRecord: vi.fn().mockResolvedValue(record),
  };
  const deliveryState: DataAccessExportRuntimeDeliveryStore = {
    persistDownloadGrant: vi.fn().mockImplementation(async (grant) => ({
      id: randomUUID(),
      artifactId: ARTIFACT_ID,
      userId: grant.userId,
      deliverySchemaVersion: grant.deliverySchemaVersion,
      tokenHash: grant.tokenHash,
      issuedAt: new Date(grant.issuedAt),
      expiresAt: new Date(grant.expiresAt),
      revokedAt: grant.revokedAt ? new Date(grant.revokedAt) : null,
      createdAt: new Date(grant.issuedAt),
    })),
    getOwnedDownloadGrantByTokenHash: vi.fn().mockResolvedValue(grantRow),
  };
  return { artifacts, deliveryState };
};

describe('data-access export delivery runtime', () => {
  it('returns a sanitized owner status and flips availability at exact artifact expiry', async () => {
    const record = createRecord({ expiresAt: new Date(NOW.getTime() + 1) });
    const stores = createStores(record);
    const storage = createStorage();
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    const beforeExpiry = await runtime.getStatus(USER_ID, ARTIFACT_REFERENCE);
    expect(beforeExpiry).toEqual({
      status: 'ready',
      value: {
        schemaVersion: 1,
        artifactReference: ARTIFACT_REFERENCE,
        state: 'available',
        createdAt: record.artifact.createdAt.toISOString(),
        expiresAt: record.artifact.expiresAt.toISOString(),
        availableAt: record.artifact.availableAt!.toISOString(),
        revokedAt: null,
        failedAt: null,
        deletedAt: null,
        downloadAvailable: true,
      },
    });
    expect(JSON.stringify(beforeExpiry)).not.toMatch(
      /objectKey|sha256|tokenHash|requestReference|userId/iu,
    );

    const expiredRuntime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => record.artifact.expiresAt,
    );
    const atExpiry = await expiredRuntime.getStatus(
      USER_ID,
      ARTIFACT_REFERENCE,
    );
    expect(atExpiry).toMatchObject({
      status: 'ready',
      value: { downloadAvailable: false },
    });
  });

  it('returns not found for an owner-scoped miss without touching storage', async () => {
    const stores = createStores(null, null);
    const storage = createStorage();
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    await expect(
      runtime.getStatus(OTHER_USER_ID, ARTIFACT_REFERENCE),
    ).resolves.toEqual({ status: 'not_found' });
    await expect(
      runtime.issueGrant(OTHER_USER_ID, ARTIFACT_REFERENCE),
    ).resolves.toEqual({ status: 'not_found' });
    await expect(
      runtime.download(OTHER_USER_ID, ARTIFACT_REFERENCE, TOKEN),
    ).resolves.toEqual({ status: 'not_found' });
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
  });

  it('issues a raw grant once while persisting only its hash', async () => {
    const stores = createStores(createRecord(), null);
    const storage = createStorage();
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    const result = await runtime.issueGrant(USER_ID, ARTIFACT_REFERENCE);
    expect(result.status).toBe('issued');
    if (result.status !== 'issued') throw new Error('Grant was not issued');
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(result.expiresAt).toBe(
      new Date(NOW.getTime() + 5 * 60_000).toISOString(),
    );

    expect(stores.deliveryState.persistDownloadGrant).toHaveBeenCalledTimes(1);
    const persistence = vi.mocked(stores.deliveryState.persistDownloadGrant)
      .mock.calls[0]![0];
    expect(persistence.tokenHash).toMatch(/^[0-9a-f]{64}$/u);
    expect(JSON.stringify(persistence)).not.toContain(result.token);
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
  });

  it('does not issue grants for unavailable or expired artifacts', async () => {
    for (const record of [
      createRecord({ state: 'pending_storage' }),
      createRecord({ expiresAt: NOW }),
      createRecord({ state: 'revoked' }),
    ]) {
      const stores = createStores(record, null);
      const runtime = new DataAccessExportDeliveryRuntimeService(
        stores.artifacts,
        stores.deliveryState,
        createStorage(),
        () => NOW,
      );
      await expect(
        runtime.issueGrant(USER_ID, ARTIFACT_REFERENCE),
      ).resolves.toEqual({ status: 'unavailable' });
      expect(stores.deliveryState.persistDownloadGrant).not.toHaveBeenCalled();
    }
  });

  it('fails wrong token lookup before any storage read', async () => {
    const stores = createStores(createRecord(), null);
    const storage = createStorage();
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    await expect(
      runtime.download(USER_ID, ARTIFACT_REFERENCE, TOKEN),
    ).resolves.toEqual({ status: 'not_authorized' });
    expect(
      stores.deliveryState.getOwnedDownloadGrantByTokenHash,
    ).toHaveBeenCalledWith(
      USER_ID,
      ARTIFACT_REFERENCE,
      hashDataAccessExportDownloadGrantToken(ARTIFACT_REFERENCE, TOKEN),
    );
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
  });

  it('blocks expired and revoked grants before storage read', async () => {
    for (const grantRow of [
      createGrantRow({ expiresAt: NOW }),
      createGrantRow({ revokedAt: new Date(NOW.getTime() - 1_000) }),
    ]) {
      const stores = createStores(createRecord(), grantRow);
      const storage = createStorage();
      const runtime = new DataAccessExportDeliveryRuntimeService(
        stores.artifacts,
        stores.deliveryState,
        storage,
        () => NOW,
      );
      await expect(
        runtime.download(USER_ID, ARTIFACT_REFERENCE, TOKEN),
      ).resolves.toEqual({ status: 'not_authorized' });
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
    }
  });

  it('returns verified bytes for a valid owner session and grant', async () => {
    const stores = createStores(createRecord(), createGrantRow());
    const storage = createStorage();
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    const result = await runtime.download(USER_ID, ARTIFACT_REFERENCE, TOKEN);
    expect(result).toEqual({
      status: 'ready',
      artifactReference: ARTIFACT_REFERENCE,
      filename: 'smart-fitness-data-export.json',
      mediaType: 'application/json',
      byteLength: BODY.byteLength,
      body: BODY,
    });
    expect(JSON.stringify({ ...result, body: undefined })).not.toMatch(
      /objectKey|sha256|tokenHash|requestReference|userId/iu,
    );
    expect(storage.getPrivateObject).toHaveBeenCalledTimes(1);
  });

  it('fails closed on corrupted storage or unsupported durable schema', async () => {
    const corrupted = Buffer.from('{"tampered":true}', 'utf8');
    const stores = createStores(createRecord(), createGrantRow());
    const storage = createStorage(corrupted);
    const runtime = new DataAccessExportDeliveryRuntimeService(
      stores.artifacts,
      stores.deliveryState,
      storage,
      () => NOW,
    );

    await expect(
      runtime.download(USER_ID, ARTIFACT_REFERENCE, TOKEN),
    ).resolves.toEqual({ status: 'unavailable' });

    const unsupportedStores = createStores(
      createRecord({ deliverySchemaVersion: 2 }),
      createGrantRow(),
    );
    const unsupportedRuntime = new DataAccessExportDeliveryRuntimeService(
      unsupportedStores.artifacts,
      unsupportedStores.deliveryState,
      createStorage(),
      () => NOW,
    );
    await expect(
      unsupportedRuntime.getStatus(USER_ID, ARTIFACT_REFERENCE),
    ).resolves.toEqual({ status: 'unavailable' });
  });
});
