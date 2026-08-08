import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T14:00:00.000Z');

runTests(
  'data-access export delivery owner integrity against PostgreSQL',
  () => {
    let pool: ReturnType<typeof createDatabase>['pool'];

    beforeAll(() => {
      pool = createDatabase(databaseUrl!).pool;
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

    const createRequest = async (userId: string): Promise<string> => {
      const requestReference = `owner-integrity-${randomUUID()}`;
      const result = await pool.query<{ id: string }>(
        `insert into data_access_export_requests
       (user_id, request_reference, audit_schema_version,
        preparation_schema_version, format, surface_ids, request_fingerprint,
        identity_reverified_at, created_at)
       values ($1, $2, 1, 1, 'json_v1', $3::jsonb, $4, $5, $5)
       returning id;`,
        [
          userId,
          requestReference,
          JSON.stringify(['profile_and_account_metadata']),
          createHash('sha256').update(requestReference).digest('hex'),
          NOW,
        ],
      );
      return result.rows[0]!.id;
    };

    it(
      'rejects an artifact whose owner does not own its durable export request',
      async () => {
        const requestOwnerId = await createUser('request-owner');
        const wrongArtifactOwnerId = await createUser('wrong-artifact-owner');
        const requestId = await createRequest(requestOwnerId);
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
              wrongArtifactOwnerId,
              requestId,
              `private/data-access-export/v1/${artifactReference}.json`,
              'a'.repeat(64),
              NOW,
              new Date(NOW.getTime() + 60_000),
            ],
          ),
        ).rejects.toMatchObject({ code: '23503' });
      },
    );

    it('rejects a grant whose owner does not own its artifact', async () => {
      const artifactOwnerId = await createUser('artifact-owner');
      const wrongGrantOwnerId = await createUser('wrong-grant-owner');
      const requestId = await createRequest(artifactOwnerId);
      const artifactReference = randomUUID();
      const artifact = await pool.query<{ id: string }>(
        `insert into data_access_export_artifacts
       (artifact_reference, user_id, request_id, delivery_schema_version,
        object_key, filename, media_type, byte_length, sha256, state,
        created_at, expires_at, available_at)
       values ($1, $2, $3, 1, $4,
        'smart-fitness-data-export.json', 'application/json', 10, $5,
        'available', $6, $7, $6)
       returning id;`,
        [
          artifactReference,
          artifactOwnerId,
          requestId,
          `private/data-access-export/v1/${artifactReference}.json`,
          'b'.repeat(64),
          NOW,
          new Date(NOW.getTime() + 60_000),
        ],
      );

      await expect(
        pool.query(
          `insert into data_access_export_download_grants
         (artifact_id, user_id, delivery_schema_version, token_hash,
          issued_at, expires_at, created_at)
         values ($1, $2, 1, $3, $4, $5, $4);`,
          [
            artifact.rows[0]!.id,
            wrongGrantOwnerId,
            'c'.repeat(64),
            NOW,
            new Date(NOW.getTime() + 30_000),
          ],
        ),
      ).rejects.toMatchObject({ code: '23503' });
    });
  },
);
