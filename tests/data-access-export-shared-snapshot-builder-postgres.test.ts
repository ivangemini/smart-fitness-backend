import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import { createDataAccessExportRequestIdentity } from '../src/privacy/data-access-export-audit.js';
import { createDataAccessExportSnapshotProjectionLoaders } from '../src/privacy/data-access-export-generation-runtime.js';
import { createSharedSnapshotDataAccessExportArtifactBuilder } from '../src/privacy/data-access-export-shared-snapshot-builder.js';
import { DataAccessExportRequestRepository } from '../src/repositories/data-access-export-request-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const NOW = new Date('2026-08-08T18:30:00.000Z');

const waitForWeightHistoryReader = async (
  pool: ReturnType<typeof createDatabase>['pool'],
): Promise<void> => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await pool.query<{ waiting: number }>(
      `select count(*)::int as waiting
       from pg_locks
       where relation = 'weight_history'::regclass
         and granted = false;`,
    );
    if ((result.rows[0]?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Shared-snapshot builder did not reach weight_history lock');
};

runTests(
  'data-access export shared snapshot builder against PostgreSQL',
  () => {
    let pool: ReturnType<typeof createDatabase>['pool'];
    let db: Database;
    let requests: DataAccessExportRequestRepository;

    beforeAll(() => {
      const created = createDatabase(databaseUrl!);
      pool = created.pool;
      db = created.db;
      requests = new DataAccessExportRequestRepository(db);
    });

    beforeEach(async () => {
      await pool.query('truncate users restart identity cascade;');
    });

    afterAll(async () => {
      await pool?.end();
    });

    it('cannot mix pre-commit profile data with post-commit progress data across selected surfaces', async () => {
      const userId = randomUUID();
      const requestReference = `shared-snapshot-${randomUUID()}`;
      await pool.query(
        `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Snapshot Old');`,
        [userId, `shared-snapshot-${randomUUID()}@example.com`],
      );

      const identity = createDataAccessExportRequestIdentity({
        userId,
        request: {
          schemaVersion: 1,
          format: 'json_v1',
          surfaceIds: [
            'profile_and_account_metadata',
            'progress_measurements_and_weight',
          ],
        },
      });
      if (!identity) throw new Error('Test export request identity failed');
      const persisted = await requests.createOrReplay({
        ...identity,
        userId,
        requestReference,
        createdAt: NOW.toISOString(),
        identityReverifiedAt: new Date(NOW.getTime() - 1_000).toISOString(),
        reusableAuthorizationStored: false,
      });
      if (persisted.status === 'conflict') {
        throw new Error('Test export request unexpectedly conflicted');
      }

      const blocker = await pool.connect();
      let blockerOpen = false;
      try {
        await blocker.query('begin;');
        blockerOpen = true;
        await blocker.query(
          'lock table weight_history in access exclusive mode;',
        );
        await blocker.query(
          `update users set display_name = 'Snapshot New' where id = $1;`,
          [userId],
        );
        await blocker.query(
          `insert into weight_history (id, user_id, measured_at, value, unit)
         values ($1, $2, $3, 99.9, 'kg');`,
          [randomUUID(), userId, NOW],
        );

        const build = createSharedSnapshotDataAccessExportArtifactBuilder({
          db,
          createProjectionLoaders:
            createDataAccessExportSnapshotProjectionLoaders,
        });
        const buildPromise = build({
          authenticatedUserId: userId,
          requestReference,
        });

        await waitForWeightHistoryReader(pool);
        await blocker.query('commit;');
        blockerOpen = false;

        const result = await buildPromise;
        expect(result.status).toBe('generated');
        if (result.status !== 'generated') return;

        const assembly = JSON.parse(result.artifact.bytes.toString('utf8')) as {
          projections: Array<{
            surfaceId: string;
            account?: { displayName: string | null };
            weightHistory?: unknown[];
          }>;
        };
        const profile = assembly.projections.find(
          (projection) =>
            projection.surfaceId === 'profile_and_account_metadata',
        );
        const progress = assembly.projections.find(
          (projection) =>
            projection.surfaceId === 'progress_measurements_and_weight',
        );

        expect(profile?.account?.displayName).toBe('Snapshot Old');
        expect(progress?.weightHistory).toEqual([]);

        const current = await pool.query<{ display_name: string }>(
          'select display_name from users where id = $1;',
          [userId],
        );
        const weights = await pool.query<{ count: number }>(
          'select count(*)::int as count from weight_history where user_id = $1;',
          [userId],
        );
        expect(current.rows[0]?.display_name).toBe('Snapshot New');
        expect(weights.rows[0]?.count).toBe(1);
      } finally {
        if (blockerOpen) await blocker.query('rollback;');
        blocker.release();
      }
    });
  },
);
