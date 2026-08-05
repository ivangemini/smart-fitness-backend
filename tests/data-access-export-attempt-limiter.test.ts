import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { createDatabase } from '../src/db/client.js';
import {
  DATA_ACCESS_EXPORT_ATTEMPT_POLICY,
  createPostgresDataAccessExportAttemptGuard,
} from '../src/privacy/data-access-export-attempt-limiter.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'export-limiter-access-secret-000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'export-limiter-refresh-secret-00000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_attempt_limiter_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: testDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

const validPayload = {
  schemaVersion: 1,
  format: 'json_v1',
  surfaceIds: ['profile_and_account_metadata'],
  password: 'WrongPassword123!',
};

type UserSession = {
  user: { id: string; email: string };
  accessToken: string;
};

runTests('data access export attempt limiter', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const databases: Array<ReturnType<typeof createDatabase>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;
  let currentTime = new Date('2026-08-05T10:00:00.000Z');

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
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
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });

    databases.push(createDatabase(testDatabaseUrl.toString()));
    databases.push(createDatabase(testDatabaseUrl.toString()));
    const first = databases[0];
    const second = databases[1];
    if (!first || !second)
      throw new Error('Limiter databases were not initialized');

    apps.push(
      createApp({
        config: testConfig,
        dataAccessExportRoutes: {
          consumeAttempt: createPostgresDataAccessExportAttemptGuard(first.db, {
            now: () => currentTime,
          }),
        },
      }),
    );
    apps.push(
      createApp({
        config: testConfig,
        dataAccessExportRoutes: {
          consumeAttempt: createPostgresDataAccessExportAttemptGuard(
            second.db,
            {
              now: () => currentTime,
            },
          ),
        },
      }),
    );
  }, 120_000);

  beforeEach(async () => {
    currentTime = new Date('2026-08-05T10:00:00.000Z');
    await pool?.query(
      'truncate data_access_export_attempt_limits, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    while (apps.length) await apps.pop()?.close();
    while (databases.length) await databases.pop()?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const app = (index: number) => {
    const instance = apps[index];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };

  const register = async (): Promise<UserSession> => {
    const response = await app(0).inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `export-limit-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: 'Export Limit Test',
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as UserSession;
  };

  const prepare = (appIndex: number, accessToken: string) =>
    app(appIndex).inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: validPayload,
    });

  it('enforces one atomic account budget across independent app instances', async () => {
    const session = await register();
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        prepare(index % 2, session.accessToken),
      ),
    );

    expect(
      responses.filter((response) => response.statusCode === 401),
    ).toHaveLength(DATA_ACCESS_EXPORT_ATTEMPT_POLICY.maxAttempts);
    expect(
      responses.filter((response) => response.statusCode === 429),
    ).toHaveLength(12 - DATA_ACCESS_EXPORT_ATTEMPT_POLICY.maxAttempts);

    const { rows } = await pool!.query<{
      requestCount: number;
      rowCount: string;
    }>(
      `select max(request_count)::int as "requestCount", count(*)::text as "rowCount"
       from data_access_export_attempt_limits
       where user_id = $1 and policy_key = $2;`,
      [session.user.id, DATA_ACCESS_EXPORT_ATTEMPT_POLICY.policyKey],
    );
    expect(rows[0]).toEqual({
      requestCount: DATA_ACCESS_EXPORT_ATTEMPT_POLICY.maxAttempts + 1,
      rowCount: '1',
    });
  });

  it('keeps denied traffic bounded and resets the same row in the next window', async () => {
    const session = await register();
    for (
      let attempt = 0;
      attempt < DATA_ACCESS_EXPORT_ATTEMPT_POLICY.maxAttempts;
      attempt += 1
    ) {
      expect((await prepare(attempt % 2, session.accessToken)).statusCode).toBe(
        401,
      );
    }
    expect((await prepare(1, session.accessToken)).statusCode).toBe(429);
    expect((await prepare(0, session.accessToken)).statusCode).toBe(429);

    currentTime = new Date(
      currentTime.getTime() +
        (DATA_ACCESS_EXPORT_ATTEMPT_POLICY.windowSeconds + 1) * 1000,
    );
    expect((await prepare(1, session.accessToken)).statusCode).toBe(401);

    const { rows } = await pool!.query<{
      requestCount: number;
      rowCount: string;
    }>(
      `select max(request_count)::int as "requestCount", count(*)::text as "rowCount"
       from data_access_export_attempt_limits
       where user_id = $1 and policy_key = $2;`,
      [session.user.id, DATA_ACCESS_EXPORT_ATTEMPT_POLICY.policyKey],
    );
    expect(rows[0]).toEqual({ requestCount: 1, rowCount: '1' });
  });

  it('does not create limiter state before authentication succeeds', async () => {
    const response = await app(0).inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      payload: validPayload,
    });
    expect(response.statusCode).toBe(401);

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from data_access_export_attempt_limits;',
    );
    expect(rows[0]?.count).toBe('0');
  });
});
