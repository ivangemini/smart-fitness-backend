import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';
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
import type { RepositoryDb } from '../src/db/repository.js';
import { DataAccessExportProfileRepository } from '../src/repositories/data-access-export-profile-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests(
  'data-access export repository shared snapshot against PostgreSQL',
  () => {
    let pool: ReturnType<typeof createDatabase>['pool'];
    let db: Database;

    beforeAll(() => {
      const created = createDatabase(databaseUrl!);
      pool = created.pool;
      db = created.db;
    });

    beforeEach(async () => {
      await pool.query('truncate users restart identity cascade;');
    });

    afterAll(async () => {
      await pool?.end();
    });

    it('reuses an established repeatable-read read-only transaction without nesting another transaction', async () => {
      const userId = randomUUID();
      const email = `snapshot-${randomUUID()}@example.com`;
      await pool.query(
        `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Snapshot Owner');`,
        [userId, email],
      );

      await db.transaction(async (transaction) => {
        await transaction.execute(
          sql`set transaction isolation level repeatable read read only`,
        );

        const nestedTransaction = vi.fn(async () => {
          throw new Error('nested transaction must not execute');
        });
        const snapshotDb = {
          select: transaction.select.bind(transaction),
          insert: transaction.insert.bind(transaction),
          update: transaction.update.bind(transaction),
          delete: transaction.delete.bind(transaction),
          execute: transaction.execute.bind(transaction),
          transaction: nestedTransaction,
        } as unknown as RepositoryDb;

        const repository = new DataAccessExportProfileRepository(snapshotDb, {
          snapshotMode: 'existing_snapshot',
        });
        const records = await repository.loadForUser(userId);

        expect(records?.account.email).toBe(email);
        expect(records?.devices).toEqual([]);
        expect(records?.fitnessProfile).toBeNull();
        expect(nestedTransaction).not.toHaveBeenCalled();
      });
    });

    it('does not expose the internal active training program selector', async () => {
      const userId = randomUUID();
      const profileId = randomUUID();
      const activeTrainingProgramId = randomUUID();
      await pool.query(
        `insert into users (id, email, password_hash, display_name)
         values ($1, $2, 'hash', 'Private Selector Owner');`,
        [userId, `selector-${randomUUID()}@example.com`],
      );
      await pool.query(
        `insert into fitness_profiles
         (id, user_id, active_training_program_id)
         values ($1, $2, $3);`,
        [profileId, userId, activeTrainingProgramId],
      );

      const repository = new DataAccessExportProfileRepository(db);
      const records = await repository.loadForUser(userId);

      expect(records?.fitnessProfile).not.toBeNull();
      expect(records?.fitnessProfile).not.toHaveProperty(
        'activeTrainingProgramId',
      );
      expect(JSON.stringify(records?.fitnessProfile)).not.toContain(
        activeTrainingProgramId,
      );
    });
  },
);
