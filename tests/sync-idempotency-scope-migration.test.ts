import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

runDbTests('sync operation idempotency scope migration', () => {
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

  const createUserAndDevice = async () => {
    const userId = randomUUID();
    const deviceId = randomUUID();
    createdUsers.push(userId);

    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Sync User');`,
      [userId, `sync-scope-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into devices
       (id, user_id, device_name, platform, app_version, last_seen_at)
       values ($1, $2, 'iPhone', 'ios', '1.0.0', now());`,
      [deviceId, userId],
    );

    return { userId, deviceId };
  };

  const insertOperation = async (
    userId: string,
    deviceId: string,
    idempotencyKey: string,
  ) =>
    pool.query(
      `insert into sync_operations
       (id, user_id, device_id, entity_type, entity_id, operation_type, status,
        base_revision, revision, payload, idempotency_key, applied_at)
       values ($1, $2, $3, 'weightHistory', $4, 'upsert', 'applied',
        0, 1, '{}'::jsonb, $5, now());`,
      [randomUUID(), userId, deviceId, randomUUID(), idempotencyKey],
    );

  it('keeps the unique key scoped to one authenticated user', async () => {
    const first = await createUserAndDevice();
    const second = await createUserAndDevice();
    const sharedKey = `shared:${randomUUID()}`;

    await insertOperation(first.userId, first.deviceId, sharedKey);
    await insertOperation(second.userId, second.deviceId, sharedKey);

    await expect(
      insertOperation(first.userId, first.deviceId, sharedKey),
    ).rejects.toMatchObject({ code: '23505' });

    const { rows } = await pool.query<{ user_id: string }>(
      `select user_id
       from sync_operations
       where idempotency_key = $1
       order by user_id;`,
      [sharedKey],
    );
    expect(rows.map((row) => row.user_id).sort()).toEqual(
      [first.userId, second.userId].sort(),
    );
  });

  it('replaces the global unique index with the user-scoped index', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `select indexname
       from pg_indexes
       where schemaname = 'public'
         and tablename = 'sync_operations';`,
    );
    const names = rows.map((row) => row.indexname);

    expect(names).toContain('sync_operations_user_id_idempotency_key_unique');
    expect(names).not.toContain('sync_operations_idempotency_key_unique');
  });
});
