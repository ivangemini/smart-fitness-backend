import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import { createDataAccessExportArtifactLifecycle } from '../src/privacy/data-access-export-delivery-contract.js';
import { DataAccessExportCleanupOperationRepository } from '../src/repositories/data-access-export-cleanup-operation-repository.js';
import { DataAccessExportDeliveryRepository } from '../src/repositories/data-access-export-delivery-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T14:00:00.000Z');

const createArtifact = (): DataAccessExportJsonArtifact => {
  const bytes = Buffer.from('{"schemaVersion":1,"lease":true}', 'utf8');
  return {
    artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
    mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
    filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
    byteLength: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
  };
};

runTests('data-access export cleanup lease recovery against PostgreSQL', () => {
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

  it('reclaims the same operation only after lease expiry and invalidates the old claim token', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Lease Test');`,
      [userId, `lease-${randomUUID()}@example.com`],
    );

    const createdAt = new Date(NOW.getTime() - 120_000);
    const requestReference = `lease-${randomUUID()}`;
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
      artifact: createArtifact(),
      now: createdAt,
      retentionMs: 30_000,
    });
    if (!lifecycle) throw new Error('Test lifecycle was invalid');
    await delivery.createOrReplayArtifact(lifecycle);

    const firstToken = randomUUID();
    const first = await cleanup.claimNextDue(
      firstToken,
      NOW,
      new Date(NOW.getTime() + 60_000),
    );
    expect(first).not.toBeNull();
    expect(first!.operation.attemptCount).toBe(1);
    expect(first!.operation.claimToken).toBe(firstToken);

    await expect(
      cleanup.claimNextDue(
        randomUUID(),
        new Date(NOW.getTime() + 30_000),
        new Date(NOW.getTime() + 90_000),
      ),
    ).resolves.toBeNull();

    const secondToken = randomUUID();
    const recovered = await cleanup.claimNextDue(
      secondToken,
      new Date(NOW.getTime() + 61_000),
      new Date(NOW.getTime() + 121_000),
    );
    expect(recovered).not.toBeNull();
    expect(recovered!.operation.id).toBe(first!.operation.id);
    expect(recovered!.operation.attemptCount).toBe(2);
    expect(recovered!.operation.claimToken).toBe(secondToken);

    await expect(
      cleanup.completeClaimAfterStorageDeletion(
        recovered!.operation,
        firstToken,
        new Date(NOW.getTime() + 62_000),
      ),
    ).resolves.toBe(false);

    const persisted = await pool.query<{
      status: string;
      claim_token: string | null;
      attempt_count: number;
    }>(
      `select status, claim_token, attempt_count
       from data_access_export_cleanup_operations
       where id = $1;`,
      [recovered!.operation.id],
    );
    expect(persisted.rows[0]).toEqual({
      status: 'claimed',
      claim_token: secondToken,
      attempt_count: 2,
    });
  });
});
