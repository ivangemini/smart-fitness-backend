import { createHash, randomUUID } from 'node:crypto';

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { DataAccessExportCleanupOperationRepository } from '../src/repositories/data-access-export-cleanup-operation-repository.js';
import { DataAccessExportDeliveryRepository } from '../src/repositories/data-access-export-delivery-repository.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import {
  createDataAccessExportArtifactLifecycle,
  issueDataAccessExportDownloadGrant,
  markDataAccessExportArtifactAvailable,
} from '../src/privacy/data-access-export-delivery-contract.js';
import { DataAccessExportCleanupService } from '../src/services/data-access-export-cleanup/index.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T14:00:00.000Z');

const createArtifactBytes = (label: string): DataAccessExportJsonArtifact => {
  const bytes = Buffer.from(
    JSON.stringify({ schemaVersion: 1, label }),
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

runTests('data-access export delivery persistence against PostgreSQL', () => {
  let pool: ReturnType<typeof createDatabase>['pool'];
  let db: Database;
  let delivery: DataAccessExportDeliveryRepository;
  let cleanup: DataAccessExportCleanupOperationRepository;

  beforeAll(() => {
    const created = createDatabase(databaseUrl!);
    pool = created.pool;
    db = created.db;
    delivery = new DataAccessExportDeliveryRepository(db);
    cleanup = new DataAccessExportCleanupOperationRepository(db);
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

  const createRequest = async (
    userId: string,
    label: string,
    createdAt = new Date(NOW.getTime() - 60_000),
  ): Promise<string> => {
    const requestReference = `export-${label}-${randomUUID()}`;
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
    return requestReference;
  };

  const createLifecycle = async (input: {
    userId: string;
    label: string;
    createdAt?: Date;
    retentionMs?: number;
  }) => {
    const createdAt = input.createdAt ?? new Date(NOW.getTime() - 60_000);
    const requestReference = await createRequest(
      input.userId,
      input.label,
      createdAt,
    );
    const lifecycle = createDataAccessExportArtifactLifecycle({
      userId: input.userId,
      requestReference,
      artifact: createArtifactBytes(input.label),
      now: createdAt,
      retentionMs: input.retentionMs,
    });
    if (!lifecycle) throw new Error('Test lifecycle was invalid');
    return lifecycle;
  };

  it('creates the durable tables without any raw download token column', async () => {
    const tables = await pool.query<{ table_name: string }>(
      `select table_name
       from information_schema.tables
       where table_schema = 'public'
         and table_name like 'data_access_export_%'
       order by table_name;`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual(
      expect.arrayContaining([
        'data_access_export_artifacts',
        'data_access_export_cleanup_operations',
        'data_access_export_download_grants',
      ]),
    );

    const grantColumns = await pool.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'data_access_export_download_grants'
       order by ordinal_position;`,
    );
    const names = grantColumns.rows.map((row) => row.column_name);
    expect(names).toContain('token_hash');
    expect(names.join(' ')).not.toMatch(
      /raw.*token|token.*raw|download_token/iu,
    );
  });

  it('serializes response-loss replay to one artifact per audited request', async () => {
    const userId = await createUser('replay');
    const lifecycle = await createLifecycle({ userId, label: 'replay' });

    const results = await Promise.all([
      delivery.createOrReplayArtifact(lifecycle),
      delivery.createOrReplayArtifact(lifecycle),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([
      'created',
      'replay',
    ]);
    expect(new Set(results.map((result) => result.row.id)).size).toBe(1);

    const counts = await pool.query<{
      artifacts: string;
      cleanup: string;
    }>(
      `select
         (select count(*) from data_access_export_artifacts)::text as artifacts,
         (select count(*) from data_access_export_cleanup_operations)::text as cleanup;`,
    );
    expect(counts.rows[0]).toEqual({ artifacts: '1', cleanup: '1' });
  });

  it('persists generation drift as terminal failure and advances cleanup immediately', async () => {
    const userId = await createUser('generation-drift');
    const lifecycle = await createLifecycle({
      userId,
      label: 'generation-drift',
    });
    const created = await delivery.createOrReplayArtifact(lifecycle);

    const failed = await delivery.failPendingArtifact(
      userId,
      lifecycle.artifactReference,
      created.row.stateVersion,
      'generation_drift',
      NOW,
    );

    expect(failed).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    const cleanupRow = await pool.query<{ due_at: Date }>(
      `select due_at
       from data_access_export_cleanup_operations
       where artifact_id = $1;`,
      [created.row.id],
    );
    expect(cleanupRow.rows[0]?.due_at).toEqual(NOW);
  });

  it('keeps artifact and grant reads owner-scoped and persists hash only', async () => {
    const ownerId = await createUser('owner');
    const otherId = await createUser('other');
    const pending = await createLifecycle({ userId: ownerId, label: 'owned' });
    const created = await delivery.createOrReplayArtifact(pending);
    const availableAt = new Date(NOW.getTime() - 30_000);
    const row = await delivery.markArtifactAvailable(
      ownerId,
      pending.artifactReference,
      created.row.stateVersion,
      availableAt,
    );
    expect(row?.state).toBe('available');

    const available = markDataAccessExportArtifactAvailable(
      pending,
      availableAt,
    );
    if (!available) throw new Error('Test lifecycle did not become available');
    const issued = issueDataAccessExportDownloadGrant({
      lifecycle: available,
      authenticatedUserId: ownerId,
      now: new Date(NOW.getTime() - 20_000),
      ttlMs: 60_000,
    });
    if (!issued) throw new Error('Test grant was invalid');
    const grant = await delivery.persistDownloadGrant(issued.persistence);
    expect(grant?.tokenHash).toBe(issued.persistence.tokenHash);

    await expect(
      delivery.getOwnedArtifact(otherId, pending.artifactReference),
    ).resolves.toBeNull();
    await expect(
      delivery.getOwnedDownloadGrantByTokenHash(
        otherId,
        pending.artifactReference,
        issued.persistence.tokenHash,
      ),
    ).resolves.toBeNull();

    const stored = await pool.query<{ token_hash: string }>(
      'select token_hash from data_access_export_download_grants;',
    );
    expect(stored.rows[0]?.token_hash).toBe(issued.persistence.tokenHash);
    expect(JSON.stringify(stored.rows)).not.toContain(issued.token);
  });

  it('rejects overlong artifact retention and overlong grant TTL in PostgreSQL', async () => {
    const userId = await createUser('checks');
    const requestReference = await createRequest(userId, 'checks', NOW);
    const request = await pool.query<{ id: string }>(
      'select id from data_access_export_requests where request_reference = $1;',
      [requestReference],
    );
    const artifactReference = randomUUID();

    await expect(
      pool.query(
        `insert into data_access_export_artifacts
         (artifact_reference, user_id, request_id, delivery_schema_version,
          object_key, filename, media_type, byte_length, sha256, state,
          created_at, expires_at)
         values ($1, $2, $3, 1, $4,
          'smart-fitness-data-export.json', 'application/json', 10, $5,
          'pending_storage', $6, $7);`,
        [
          artifactReference,
          userId,
          request.rows[0]!.id,
          `private/data-access-export/v1/${artifactReference}.json`,
          'a'.repeat(64),
          NOW,
          new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1),
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const lifecycle = await createLifecycle({ userId, label: 'grant-check' });
    const created = await delivery.createOrReplayArtifact(lifecycle);
    const availableAt = new Date(NOW.getTime() - 10_000);
    const available = await delivery.markArtifactAvailable(
      userId,
      lifecycle.artifactReference,
      created.row.stateVersion,
      availableAt,
    );
    expect(available).not.toBeNull();

    await expect(
      pool.query(
        `insert into data_access_export_download_grants
         (artifact_id, user_id, delivery_schema_version, token_hash,
          issued_at, expires_at, created_at)
         values ($1, $2, 1, $3, $4, $5, $4);`,
        [
          available!.id,
          userId,
          'b'.repeat(64),
          NOW,
          new Date(NOW.getTime() + 15 * 60 * 1000 + 1),
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('claims concurrent cleanup work exactly once per operation and recovers expired leases', async () => {
    const userId = await createUser('claims');
    for (const label of ['first', 'second']) {
      const lifecycle = await createLifecycle({
        userId,
        label,
        createdAt: new Date(NOW.getTime() - 120_000),
        retentionMs: 30_000,
      });
      await delivery.createOrReplayArtifact(lifecycle);
    }

    const [first, second] = await Promise.all([
      cleanup.claimNextDue(randomUUID(), NOW, new Date(NOW.getTime() + 60_000)),
      cleanup.claimNextDue(randomUUID(), NOW, new Date(NOW.getTime() + 60_000)),
    ]);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first!.operation.id).not.toBe(second!.operation.id);
    expect(first!.operation.attemptCount).toBe(1);
    expect(second!.operation.attemptCount).toBe(1);

    await pool.query(
      `update data_access_export_cleanup_operations
       set status = 'pending', claim_token = null,
           claim_lease_expires_at = null, attempt_count = 0;`,
    );
    const initial = await cleanup.claimNextDue(
      randomUUID(),
      NOW,
      new Date(NOW.getTime() + 60_000),
    );
    expect(initial?.operation.attemptCount).toBe(1);
    const recovered = await cleanup.claimNextDue(
      randomUUID(),
      new Date(NOW.getTime() + 61_000),
      new Date(NOW.getTime() + 121_000),
    );
    expect(recovered).not.toBeNull();
    expect(recovered!.operation.attemptCount).toBeGreaterThanOrEqual(1);
  });

  it('does not mark bytes deleted for a wrong claim token or a storage failure', async () => {
    const userId = await createUser('delete-guard');
    const lifecycle = await createLifecycle({
      userId,
      label: 'delete-guard',
      createdAt: new Date(NOW.getTime() - 120_000),
      retentionMs: 30_000,
    });
    await delivery.createOrReplayArtifact(lifecycle);

    const claimed = await cleanup.claimNextDue(
      randomUUID(),
      NOW,
      new Date(NOW.getTime() + 60_000),
    );
    expect(claimed).not.toBeNull();
    await expect(
      cleanup.completeClaimAfterStorageDeletion(
        claimed!.operation,
        randomUUID(),
        NOW,
      ),
    ).resolves.toBe(false);
    const unchanged = await delivery.getOwnedArtifact(
      userId,
      lifecycle.artifactReference,
    );
    expect(unchanged?.state).not.toBe('deleted');

    await cleanup.releaseClaim({
      operation: claimed!.operation,
      claimToken: claimed!.operation.claimToken!,
      errorCode: 'TEST_RESET',
      now: NOW,
    });
    const storage: PrivateObjectStorageProvider = {
      createSignedPrivateUpload: vi.fn(),
      putPrivateObject: vi.fn(),
      headPrivateObject: vi.fn(),
      getPrivateObject: vi.fn(),
      deletePrivateObject: vi
        .fn()
        .mockRejectedValue(new Error('secret provider error')),
    };
    const service = new DataAccessExportCleanupService(cleanup, storage, {
      now: () => NOW,
    });
    await expect(service.cleanupDueBatch(1)).resolves.toEqual({
      claimed: 1,
      completed: 0,
      failed: 1,
    });
    const afterFailure = await delivery.getOwnedArtifact(
      userId,
      lifecycle.artifactReference,
    );
    expect(afterFailure?.state).not.toBe('deleted');
    const operation = await pool.query<{
      status: string;
      last_error_code: string | null;
    }>(
      'select status, last_error_code from data_access_export_cleanup_operations;',
    );
    expect(operation.rows[0]).toEqual({
      status: 'pending',
      last_error_code: 'DATA_ACCESS_EXPORT_PRIVATE_STORAGE_UNAVAILABLE',
    });
  });

  it('marks artifact and cleanup complete only after storage confirms deletion', async () => {
    const userId = await createUser('success');
    const lifecycle = await createLifecycle({
      userId,
      label: 'success',
      createdAt: new Date(NOW.getTime() - 120_000),
      retentionMs: 30_000,
    });
    await delivery.createOrReplayArtifact(lifecycle);
    const storage: PrivateObjectStorageProvider = {
      createSignedPrivateUpload: vi.fn(),
      putPrivateObject: vi.fn(),
      headPrivateObject: vi.fn(),
      getPrivateObject: vi.fn(),
      deletePrivateObject: vi.fn().mockResolvedValue(undefined),
    };
    const service = new DataAccessExportCleanupService(cleanup, storage, {
      now: () => NOW,
    });

    await expect(service.cleanupDueBatch(1)).resolves.toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
    });
    expect(storage.deletePrivateObject).toHaveBeenCalledWith(
      lifecycle.objectKey,
    );
    const artifact = await delivery.getOwnedArtifact(
      userId,
      lifecycle.artifactReference,
    );
    expect(artifact?.state).toBe('deleted');
    expect(artifact?.deletedAt).toEqual(NOW);
    const operation = await pool.query<{
      status: string;
      completed_at: Date | null;
    }>(
      'select status, completed_at from data_access_export_cleanup_operations;',
    );
    expect(operation.rows[0]).toEqual({
      status: 'completed',
      completed_at: NOW,
    });
  });

  it('cascades all delivery metadata with account deletion', async () => {
    const userId = await createUser('cascade');
    const lifecycle = await createLifecycle({ userId, label: 'cascade' });
    const created = await delivery.createOrReplayArtifact(lifecycle);
    const availableAt = new Date(NOW.getTime() - 30_000);
    await delivery.markArtifactAvailable(
      userId,
      lifecycle.artifactReference,
      created.row.stateVersion,
      availableAt,
    );
    const available = markDataAccessExportArtifactAvailable(
      lifecycle,
      availableAt,
    )!;
    const issued = issueDataAccessExportDownloadGrant({
      lifecycle: available,
      authenticatedUserId: userId,
      now: new Date(NOW.getTime() - 20_000),
      ttlMs: 60_000,
    })!;
    await delivery.persistDownloadGrant(issued.persistence);

    await pool.query('delete from users where id = $1;', [userId]);
    const counts = await pool.query<{
      artifacts: string;
      grants: string;
      cleanup: string;
      requests: string;
    }>(
      `select
         (select count(*) from data_access_export_artifacts)::text as artifacts,
         (select count(*) from data_access_export_download_grants)::text as grants,
         (select count(*) from data_access_export_cleanup_operations)::text as cleanup,
         (select count(*) from data_access_export_requests)::text as requests;`,
    );
    expect(counts.rows[0]).toEqual({
      artifacts: '0',
      grants: '0',
      cleanup: '0',
      requests: '0',
    });
  });
});
