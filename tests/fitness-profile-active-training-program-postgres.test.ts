import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

runDbTests(
  'fitness profile active training program PostgreSQL contract',
  () => {
    const pool = new Pool({ connectionString: databaseUrl });
    const createdUsers: string[] = [];

    afterEach(async () => {
      if (createdUsers.length === 0) return;
      await pool.query('delete from users where id = any($1::uuid[]);', [
        createdUsers.splice(0),
      ]);
    });

    afterAll(async () => {
      await pool.end();
    });

    it('creates a nullable UUID selector without a training-program foreign key', async () => {
      const column = await pool.query<{
        data_type: string;
        is_nullable: string;
      }>(
        `select data_type, is_nullable
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'fitness_profiles'
         and column_name = 'active_training_program_id';`,
      );

      expect(column.rows).toEqual([{ data_type: 'uuid', is_nullable: 'YES' }]);

      const foreignKeys = await pool.query<{ constraint_name: string }>(
        `select tc.constraint_name
       from information_schema.table_constraints tc
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_schema = tc.constraint_schema
        and ccu.constraint_name = tc.constraint_name
       where tc.table_schema = 'public'
         and tc.table_name = 'fitness_profiles'
         and tc.constraint_type = 'FOREIGN KEY'
         and ccu.column_name = 'active_training_program_id';`,
      );

      expect(foreignKeys.rows).toEqual([]);
    });

    it('stores an owner-private selector even when the program row has not arrived yet', async () => {
      const userId = randomUUID();
      const profileId = randomUUID();
      const activeTrainingProgramId = randomUUID();
      createdUsers.push(userId);

      await pool.query(
        `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Profile User');`,
        [userId, `fitness-profile-${randomUUID()}@example.com`],
      );
      await pool.query(
        `insert into fitness_profiles
       (id, user_id, active_training_program_id)
       values ($1, $2, $3);`,
        [profileId, userId, activeTrainingProgramId],
      );

      const selected = await pool.query<{
        active_training_program_id: string | null;
      }>(
        `select active_training_program_id
       from fitness_profiles
       where id = $1 and user_id = $2;`,
        [profileId, userId],
      );
      expect(selected.rows[0]?.active_training_program_id).toBe(
        activeTrainingProgramId,
      );

      await pool.query(
        `update fitness_profiles
       set active_training_program_id = null
       where id = $1 and user_id = $2;`,
        [profileId, userId],
      );
      const cleared = await pool.query<{
        active_training_program_id: string | null;
      }>(
        `select active_training_program_id
       from fitness_profiles
       where id = $1 and user_id = $2;`,
        [profileId, userId],
      );
      expect(cleared.rows[0]?.active_training_program_id).toBeNull();
    });
  },
);
