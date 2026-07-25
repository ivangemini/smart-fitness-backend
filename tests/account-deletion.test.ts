import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runAccountDeletionTests = baseDatabaseUrl ? describe : describe.skip;

const databaseName = 'smart_fitness_backend_account_deletion_test';
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'test-access-secret-00000000000000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'test-refresh-secret-00000000000000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

type AuthEnvelope = {
  user: { id: string; email: string };
  device: { id: string };
  session: { id: string };
  accessToken: string;
  refreshToken: string;
};

type UserForeignKey = {
  tableName: string;
  deleteRule: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

runAccountDeletionTests('account deletion', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let email = '';

  beforeAll(async () => {
    if (!adminPool || !pool || !databaseUrl) return;

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);

    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    apps.push(createApp({ config: testConfig }));
  }, 120000);

  beforeEach(async () => {
    email = `delete-${randomUUID()}@example.com`;
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    while (apps.length > 0) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };

  const register = async (deviceName = 'iPhone 15') => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Deletion Test',
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const login = async (deviceName = 'iPad Pro') => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        email,
        password: 'StrongPass123!',
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const deleteAccount = (
    accessToken: string,
    password = 'StrongPass123!',
    extra: Record<string, unknown> = {},
  ) =>
    app().inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { password, ...extra },
    });

  it('requires every direct user foreign key to cascade on deletion', async () => {
    const result = await pool!.query<UserForeignKey>(`
      select tc.table_name as "tableName", rc.delete_rule as "deleteRule"
      from information_schema.table_constraints tc
      join information_schema.referential_constraints rc
        on rc.constraint_name = tc.constraint_name
       and rc.constraint_schema = tc.constraint_schema
      join information_schema.constraint_column_usage ccu
        on ccu.constraint_name = tc.constraint_name
       and ccu.constraint_schema = tc.constraint_schema
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_schema = 'public'
        and ccu.table_name = 'users'
      order by tc.table_name;
    `);

    expect(result.rows.length).toBeGreaterThan(10);
    expect(result.rows.every((row) => row.deleteRule === 'CASCADE')).toBe(true);
  });

  it('requires authentication', async () => {
    const response = await app().inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      payload: { password: 'StrongPass123!' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_MISSING_TOKEN' },
    });
  });

  it('rejects the wrong password without changing the account', async () => {
    const auth = await register();
    const response = await deleteAccount(auth.accessToken, 'WrongPassword123!');

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_CREDENTIALS' },
    });

    const me = await app().inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
  });

  it('rejects client-supplied ownership fields', async () => {
    const auth = await register();
    const response = await deleteAccount(auth.accessToken, 'StrongPass123!', {
      userId: randomUUID(),
    });

    expect(response.statusCode).toBe(400);
    const count = await pool!.query<{ count: string }>(
      'select count(*)::text as count from users where id = $1;',
      [auth.user.id],
    );
    expect(Number(count.rows[0]?.count)).toBe(1);
  });

  it('deletes owned data, invalidates every session, and permits email reuse', async () => {
    const first = await register();
    const second = await login();
    const entityId = randomUUID();
    const now = new Date().toISOString();

    const push = await app().inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${first.accessToken}` },
      payload: {
        deviceId: first.device.id,
        clientRevision: 0,
        operations: [
          {
            entityType: 'weightHistory',
            entityId,
            operationType: 'upsert',
            baseRevision: 0,
            idempotencyKey: randomUUID(),
            payload: {
              id: entityId,
              weight: 71,
              recordedAt: now,
              createdAt: now,
              updatedAt: now,
            },
          },
        ],
      },
    });
    expect(push.statusCode).toBe(200);

    const response = await deleteAccount(first.accessToken);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });

    for (const table of [
      'users',
      'devices',
      'sessions',
      'sync_operations',
      'weight_history',
    ]) {
      const result = await pool!.query<{ count: string }>(
        `select count(*)::text as count from ${table} where ${table === 'users' ? 'id' : 'user_id'} = $1;`,
        [first.user.id],
      );
      expect(Number(result.rows[0]?.count), table).toBe(0);
    }

    for (const token of [first.accessToken, second.accessToken]) {
      const me = await app().inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(me.statusCode).toBe(401);
      expect(me.json()).toMatchObject({
        error: { code: 'AUTH_INVALID_TOKEN' },
      });
    }

    const refresh = await app().inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: second.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
    expect(refresh.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_TOKEN' },
    });

    const loginAfterDeletion = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        email,
        password: 'StrongPass123!',
        deviceName: 'Replacement device',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(loginAfterDeletion.statusCode).toBe(401);

    const replacement = await register('Replacement device');
    expect(replacement.user.email).toBe(email);
    expect(replacement.user.id).not.toBe(first.user.id);
  });
});
