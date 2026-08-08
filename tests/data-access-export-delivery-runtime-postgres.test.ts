import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import { createDataAccessExportArtifactLifecycle } from '../src/privacy/data-access-export-delivery-contract.js';
import { DataAccessExportDeliveryRuntimeService } from '../src/privacy/data-access-export-delivery-runtime.js';
import { DataAccessExportDeliveryRepository } from '../src/repositories/data-access-export-delivery-repository.js';
import { DataAccessExportRuntimeRepository } from '../src/repositories/data-access-export-runtime-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T15:00:00.000Z');
const BODY = Buffer.from('{"schemaVersion":1,"postgresRuntime":true}', 'utf8');

const artifact = (): DataAccessExportJsonArtifact => ({
  artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  byteLength: BODY.byteLength,
  sha256: createHash('sha256').update(BODY).digest('hex'),
  bytes: BODY,
});

runTests('data-access export delivery runtime against PostgreSQL', () => {
  let pool: ReturnType<typeof createDatabase>['pool'];
  let db: Database;
  let delivery: DataAccessExportDeliveryRepository;
  let runtimeRepository: DataAccessExportRuntimeRepository;

  beforeAll(() => {
    const created = createDatabase(databaseUrl!);
    pool = created.pool;
    db = created.db;
    delivery = new DataAccessExportDeliveryRepository(db);
    runtimeRepository = new DataAccessExportRuntimeRepository(db);
  });

  beforeEach(async () => {
    await pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await pool?.end();
  });

  const createUser = async (label: string): Promise<string> => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', $3);`,
      [userId, `${label}-${randomUUID()}@example.com`, label],
    );
    return userId;
  };

  const createAvailable = async (userId: string) => {
    const createdAt = new Date(NOW.getTime() - 60_000);
    const requestReference = `runtime-${randomUUID()}`;
    await pool.query(
      `insert into data_access_export_requests
       (user_id, request_reference, audit_schema_version,
        preparation_schema_version, format, surface_ids, request_fingerprint,
        identity_reverified_at, created_at)
       values ($1, $2, 1, 1, 'json_v1', $3::jsonb, $4, $5, $5);`,
      [
        userId,
        requestReference,
        JSON.stringify(['profile_and_account_metadata']),
        createHash('sha256').update(requestReference).digest('hex'),
        createdAt,
      ],
    );

    const lifecycle = createDataAccessExportArtifactLifecycle({
      userId,
      requestReference,
      artifact: artifact(),
      now: createdAt,
      retentionMs: 10 * 60_000,
    });
    if (!lifecycle) throw new Error('Test lifecycle was invalid');
    const persisted = await delivery.createOrReplayArtifact(lifecycle);
    const availableAt = new Date(NOW.getTime() - 30_000);
    const available = await delivery.markArtifactAvailable(
      userId,
      lifecycle.artifactReference,
      persisted.row.stateVersion,
      availableAt,
    );
    if (!available) throw new Error('Test artifact did not become available');
    return lifecycle;
  };

  const createStorage = (objectKey: string): PrivateObjectStorageProvider => ({
    createSignedPrivateUpload: vi.fn(),
    putPrivateObject: vi.fn(),
    headPrivateObject: vi.fn(),
    getPrivateObject: vi.fn().mockResolvedValue({
      metadata: {
        objectKey,
        contentType: 'application/json',
        contentLength: BODY.byteLength,
        createdAt: new Date(NOW.getTime() - 30_000),
      },
      body: BODY,
    }),
    deletePrivateObject: vi.fn(),
  });

  it('converges owner status to hash-only grant persistence and verified download', async () => {
    const ownerId = await createUser('owner');
    const lifecycle = await createAvailable(ownerId);
    const storage = createStorage(lifecycle.objectKey);
    const runtime = new DataAccessExportDeliveryRuntimeService(
      runtimeRepository,
      delivery,
      storage,
      () => NOW,
    );

    const status = await runtime.getStatus(ownerId, lifecycle.artifactReference);
    expect(status).toMatchObject({
      status: 'ready',
      value: {
        artifactReference: lifecycle.artifactReference,
        state: 'available',
        downloadAvailable: true,
      },
    });
    expect(JSON.stringify(status)).not.toMatch(
      /objectKey|sha256|tokenHash|requestReference|userId/iu,
    );

    const issued = await runtime.issueGrant(ownerId, lifecycle.artifactReference);
    expect(issued.status).toBe('issued');
    if (issued.status !== 'issued') throw new Error('Grant was not issued');

    const grants = await pool.query<{
      token_hash: string;
      user_id: string;
      artifact_id: string;
    }>(
      `select token_hash, user_id, artifact_id
       from data_access_export_download_grants;`,
    );
    expect(grants.rows).toHaveLength(1);
    expect(grants.rows[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(JSON.stringify(grants.rows)).not.toContain(issued.token);

    const downloaded = await runtime.download(
      ownerId,
      lifecycle.artifactReference,
      issued.token,
    );
    expect(downloaded).toEqual({
      status: 'ready',
      artifactReference: lifecycle.artifactReference,
      filename: 'smart-fitness-data-export.json',
      mediaType: 'application/json',
      byteLength: BODY.byteLength,
      body: BODY,
    });
    expect(storage.getPrivateObject).toHaveBeenCalledTimes(1);
  });

  it('keeps cross-owner and wrong-token attempts before the storage read', async () => {
    const ownerId = await createUser('owner');
    const otherId = await createUser('other');
    const lifecycle = await createAvailable(ownerId);
    const storage = createStorage(lifecycle.objectKey);
    const runtime = new DataAccessExportDeliveryRuntimeService(
      runtimeRepository,
      delivery,
      storage,
      () => NOW,
    );
    const issued = await runtime.issueGrant(ownerId, lifecycle.artifactReference);
    if (issued.status !== 'issued') throw new Error('Grant was not issued');

    await expect(
      runtime.download(otherId, lifecycle.artifactReference, issued.token),
    ).resolves.toEqual({ status: 'not_found' });
    await expect(
      runtime.download(ownerId, lifecycle.artifactReference, 'B'.repeat(43)),
    ).resolves.toEqual({ status: 'not_authorized' });
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
  });

  it('fails closed at the exact artifact expiry without issuing or reading', async () => {
    const ownerId = await createUser('owner');
    const lifecycle = await createAvailable(ownerId);
    const expiry = new Date(lifecycle.expiresAt);
    const storage = createStorage(lifecycle.objectKey);
    const runtime = new DataAccessExportDeliveryRuntimeService(
      runtimeRepository,
      delivery,
      storage,
      () => expiry,
    );

    await expect(
      runtime.getStatus(ownerId, lifecycle.artifactReference),
    ).resolves.toMatchObject({
      status: 'ready',
      value: { downloadAvailable: false },
    });
    await expect(
      runtime.issueGrant(ownerId, lifecycle.artifactReference),
    ).resolves.toEqual({ status: 'unavailable' });
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
  });
});
