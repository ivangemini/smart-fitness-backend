import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';

import { Pool } from 'pg';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;
const migrationCommand = 'npm run db:migrate';

runDbTests('database migration integration', () => {
  const bootstrapUrl = databaseUrl ? new URL(databaseUrl) : null;
  if (bootstrapUrl) {
    bootstrapUrl.pathname = '/postgres';
  }

  const adminPool = bootstrapUrl ? new Pool({ connectionString: bootstrapUrl.toString() }) : null;
  const migrationDatabaseName = `smart_fitness_backend_migration_${randomUUID().replaceAll('-', '')}`;
  const migrationDatabaseUrl = databaseUrl ? new URL(databaseUrl) : null;
  if (migrationDatabaseUrl) {
    migrationDatabaseUrl.pathname = `/${migrationDatabaseName}`;
  }
  const pool = new Pool({ connectionString: migrationDatabaseUrl?.toString() ?? '' });

  beforeAll(async () => {
    if (!adminPool || !migrationDatabaseUrl) {
      return;
    }

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [migrationDatabaseName],
    );

    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${migrationDatabaseName};`);
    }

    execSync(migrationCommand, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: migrationDatabaseUrl.toString(),
      },
      stdio: 'inherit',
    });
  }, 120000);

  afterAll(async () => {
    await pool.end();
    await adminPool?.end();
  });

  it('creates the expected tables', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `
        select table_name
        from information_schema.tables
        where table_schema = 'public'
        order by table_name;
      `,
    );

    expect(rows.map((row) => row.table_name)).toEqual([
      'body_measurements',
      'conflicts',
      'devices',
      'exercise_catalog',
      'food_catalog',
      'food_entries',
      'nutrition_targets',
      'sessions',
      'sync_operations',
      'training_programs',
      'users',
      'weight_history',
      'workout_sessions',
      'workout_templates',
    ]);
  });

  it('enforces foreign keys and unique constraints', async () => {
    const userId = randomUUID();
    await pool.query<{ id: string }>(
      `insert into users (id, email, password_hash, display_name) values ($1, 'alice@example.com', 'x', 'Alice') returning id;`,
      [userId],
    );

    const deviceId = randomUUID();
    const deviceResult = await pool.query<{ id: string }>(
      `
        insert into devices (id, user_id, device_name, platform, app_version, last_seen_at)
        values ($1, $2, 'iPhone 15', 'ios', '1.0.0', now())
        returning id;
      `,
      [deviceId, userId],
    );

    expect(deviceResult.rows[0]?.id).toBeTruthy();

    await expect(
      pool.query(
        `insert into devices (id, user_id, device_name, platform, app_version, last_seen_at) values ($1, $2, 'iPad', 'ios', '1.0.0', now());`,
        [randomUUID(), '00000000-0000-0000-0000-000000000000'],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      pool.query(
        `insert into users (id, email, password_hash, display_name) values ($1, 'alice@example.com', 'x', 'Alice 2');`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('creates indexes for updatedAt, revision, and deviceId', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `
        select indexname
        from pg_indexes
        where schemaname = 'public'
        order by indexname;
      `,
    );

    const indexNames = rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'users_updated_at_idx',
        'users_revision_idx',
        'users_device_id_idx',
        'devices_user_id_idx',
        'devices_updated_at_idx',
        'sync_operations_device_id_idx',
      ]),
    );
  });

  it('exposes soft delete and revision columns on syncable tables', async () => {
    const { rows } = await pool.query<{ table_name: string; column_name: string }>(
      `
        select table_name, column_name
        from information_schema.columns
        where table_schema = 'public'
          and table_name in ('users', 'workout_sessions', 'sync_operations')
          and column_name in ('deleted_at', 'revision', 'device_id', 'updated_by')
        order by table_name, column_name;
      `,
    );

    const pairs = rows.map((row) => `${row.table_name}.${row.column_name}`);
    expect(pairs).toEqual(
      expect.arrayContaining([
        'users.deleted_at',
        'users.revision',
        'users.device_id',
        'users.updated_by',
        'workout_sessions.deleted_at',
        'workout_sessions.revision',
        'sync_operations.deleted_at',
        'sync_operations.revision',
      ]),
    );
  });
});
