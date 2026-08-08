import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import type {
  PrivateObjectMetadata,
  PrivateObjectStorageProvider,
  PrivateStoredObject,
} from '../src/modules/object-storage/index.js';
import { createDataAccessExportRequestIdentity } from '../src/privacy/data-access-export-audit.js';
import type { DataAccessExportProfileProjection } from '../src/privacy/data-access-export-profile-projection.js';
import {
  convergeCommittedDataAccessExportStorage,
  type DataAccessExportConvergenceStore,
} from '../src/privacy/data-access-export-storage-convergence.js';
import { DataAccessExportDeliveryRepository } from '../src/repositories/data-access-export-delivery-repository.js';
import { DataAccessExportRequestRepository } from '../src/repositories/data-access-export-request-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T17:30:00.000Z');

const profileProjection = (): DataAccessExportProfileProjection => ({
  schemaVersion: 1,
  surfaceId: 'profile_and_account_metadata',
  account: {
    email: 'convergence-postgres@example.test',
    displayName: 'Convergence PostgreSQL',
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  },
  devices: [],
  fitnessProfile: null,
});

const createStorage = (options: { putStoresThenThrowsOnce?: boolean } = {}) => {
  const objects = new Map<string, Buffer>();
  let throwAfterPut = options.putStoresThenThrowsOnce ?? false;

  const storage: PrivateObjectStorageProvider = {
    createSignedPrivateUpload: vi.fn(),
    headPrivateObject: vi.fn(),
    deletePrivateObject: vi.fn(),
    putPrivateObject: vi.fn(async ({ objectKey, contentType, body, createdAt }) => {
      objects.set(objectKey, Buffer.from(body));
      if (throwAfterPut) {
        throwAfterPut = false;
        throw new Error('synthetic storage response loss');
      }
      return {
        objectKey,
        contentType,
        contentLength: body.byteLength,
        etag: 'synthetic-etag',
        createdAt: createdAt ?? NOW,
      } satisfies PrivateObjectMetadata;
    }),
    getPrivateObject: vi.fn(async (objectKey) => {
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

  return { storage, objects };
};

runTests('data-access export storage convergence against PostgreSQL', () => {
  let pool: ReturnType<typeof createDatabase>['pool'];
  let db: Database;
  let requests: DataAccessExportRequestRepository;
  let delivery: DataAccessExportDeliveryRepository;

  beforeAll(() => {
    const created = createDatabase(databaseUrl!);
    pool = created.pool;
    db = created.db;
    requests = new DataAccessExportRequestRepository(db);
    delivery = new DataAccessExportDeliveryRepository(db);
  });

  beforeEach(async () => {
    await pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await pool?.end();
  });

  const createUserAndRequest = async (label: string) => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', $3);`,
      [userId, `${label}-${randomUUID()}@example.com`, label],
    );

    const identity = createDataAccessExportRequestIdentity({
      userId,
      request: {
        schemaVersion: 1,
        format: 'json_v1',
        surfaceIds: ['profile_and_account_metadata'],
      },
    });
    if (!identity) throw new Error('Test request identity failed');
    const requestReference = `export-${label}-${randomUUID()}`;
    const persisted = await requests.createOrReplay({
      ...identity,
      userId,
      requestReference,
      createdAt: NOW.toISOString(),
      identityReverifiedAt: new Date(NOW.getTime() - 1_000).toISOString(),
      reusableAuthorizationStored: false,
    });
    if (persisted.status === 'conflict') {
      throw new Error('Test request unexpectedly conflicted');
    }
    return { userId, requestReference };
  };

  const run = (input: {
    userId: string;
    requestReference: string;
    store?: DataAccessExportConvergenceStore;
    storage: PrivateObjectStorageProvider;
  }) =>
    convergeCommittedDataAccessExportStorage({
      authenticatedUserId: input.userId,
      requestReference: input.requestReference,
      requests,
      loaders: {
        profile_and_account_metadata: vi.fn().mockResolvedValue(profileProjection()),
      },
      store: input.store ?? delivery,
      storage: input.storage,
      now: () => NOW,
      retentionMs: 60 * 60 * 1000,
    });

  it('converges concurrent retries to one durable artifact identity', async () => {
    const owner = await createUserAndRequest('concurrent');
    const { storage, objects } = createStorage();

    const results = await Promise.all([
      run({ ...owner, storage }),
      run({ ...owner, storage }),
    ]);

    expect(results.every((result) => result.status === 'available')).toBe(true);
    const references = results.flatMap((result) =>
      result.status === 'available' ? [result.artifactReference] : [],
    );
    expect(new Set(references).size).toBe(1);

    const persisted = await pool.query<{
      artifact_reference: string;
      object_key: string;
      byte_length: number;
      sha256: string;
      state: string;
    }>(
      `select artifact_reference, object_key, byte_length, sha256, state
       from data_access_export_artifacts;`,
    );
    expect(persisted.rowCount).toBe(1);
    expect(persisted.rows[0]?.state).toBe('available');
    const object = objects.get(persisted.rows[0]!.object_key);
    expect(object).toBeDefined();
    expect(object?.byteLength).toBe(persisted.rows[0]?.byte_length);
    expect(createHash('sha256').update(object!).digest('hex')).toBe(
      persisted.rows[0]?.sha256,
    );

    const cleanup = await pool.query<{ count: string }>(
      'select count(*)::text as count from data_access_export_cleanup_operations;',
    );
    expect(cleanup.rows[0]?.count).toBe('1');
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('recovers a private write after its response is lost without a second PUT', async () => {
    const owner = await createUserAndRequest('storage-loss');
    const { storage } = createStorage({ putStoresThenThrowsOnce: true });

    await expect(run({ ...owner, storage })).resolves.toEqual({
      status: 'blocked',
      code: 'storage_outcome_unknown',
      retryable: true,
    });
    const pending = await delivery.getOwnedArtifactByRequestReference(
      owner.userId,
      owner.requestReference,
    );
    expect(pending?.state).toBe('pending_storage');

    const recovered = await run({ ...owner, storage });
    expect(recovered.status).toBe('available');
    expect(storage.putPrivateObject).toHaveBeenCalledTimes(1);
  });

  it('recovers database create and availability response loss through rereads', async () => {
    const owner = await createUserAndRequest('db-loss');
    const { storage } = createStorage();
    let loseCreateResponse = true;
    let loseAvailableResponse = true;

    const store: DataAccessExportConvergenceStore = {
      getOwnedArtifactByRequestReference: (...args) =>
        delivery.getOwnedArtifactByRequestReference(...args),
      getOwnedArtifact: (...args) => delivery.getOwnedArtifact(...args),
      createOrReplayArtifact: async (...args) => {
        const result = await delivery.createOrReplayArtifact(...args);
        if (loseCreateResponse) {
          loseCreateResponse = false;
          throw new Error('synthetic create response loss');
        }
        return result;
      },
      markArtifactAvailable: async (...args) => {
        const result = await delivery.markArtifactAvailable(...args);
        if (loseAvailableResponse) {
          loseAvailableResponse = false;
          throw new Error('synthetic available response loss');
        }
        return result;
      },
    };

    const result = await run({ ...owner, store, storage });

    expect(result.status).toBe('available');
    const persisted = await delivery.getOwnedArtifactByRequestReference(
      owner.userId,
      owner.requestReference,
    );
    expect(persisted?.state).toBe('available');
    expect(storage.putPrivateObject).toHaveBeenCalledTimes(1);
  });
});
