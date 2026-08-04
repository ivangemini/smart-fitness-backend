import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type {
  DataAccessExportAttemptDecision,
  DataAccessExportAttemptGuard,
} from '../src/routes/privacy/data-access-export-routes.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runRouteTests = baseDatabaseUrl ? describe : describe.skip;

const databaseName = 'smart_fitness_backend_data_export_route_test';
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
  accessToken: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

const validPayload = {
  schemaVersion: 1,
  format: 'json_v1',
  surfaceIds: [
    'profile_and_account_metadata',
    'progress_measurements_and_weight',
  ],
  password: 'StrongPass123!',
};

runRouteTests('guarded data access export route', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let email = '';
  let attemptDecision: DataAccessExportAttemptDecision = 'allowed';
  let throwAttemptError = false;
  const consumeAttempt = vi.fn<DataAccessExportAttemptGuard>(async () => {
    if (throwAttemptError) throw new Error('rate-limit storage unavailable');
    return attemptDecision;
  });

  beforeAll(async () => {
    if (!adminPool || !pool || !databaseUrl) return;

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }

    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });

    apps.push(
      createApp({
        config: testConfig,
        dataAccessExportRoutes: { consumeAttempt },
      }),
    );
    apps.push(createApp({ config: testConfig }));
  }, 120000);

  beforeEach(async () => {
    email = `data-export-${randomUUID()}@example.com`;
    attemptDecision = 'allowed';
    throwAttemptError = false;
    consumeAttempt.mockClear();
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    while (apps.length > 0) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const enabledApp = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Enabled test app was not initialized');
    return instance;
  };

  const disabledApp = () => {
    const instance = apps[1];
    if (!instance) throw new Error('Disabled test app was not initialized');
    return instance;
  };

  const register = async (): Promise<AuthEnvelope> => {
    const response = await enabledApp().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Data Export Test',
        deviceName: 'iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const prepare = (accessToken: string, payload: unknown = validPayload) =>
    enabledApp().inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      headers: { authorization: `Bearer ${accessToken}` },
      payload,
    });

  it('is absent from the default production composition', async () => {
    const auth = await register();
    const response = await disabledApp().inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: validPayload,
    });

    expect(response.statusCode).toBe(404);
  });

  it('requires an authenticated session before consuming an attempt', async () => {
    const response = await enabledApp().inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      payload: validPayload,
    });

    expect(response.statusCode).toBe(401);
    expect(consumeAttempt).not.toHaveBeenCalled();
  });

  it('rejects malformed or duplicate surfaces before consuming an attempt', async () => {
    const auth = await register();
    const response = await prepare(auth.accessToken, {
      ...validPayload,
      surfaceIds: [
        'profile_and_account_metadata',
        'profile_and_account_metadata',
      ],
    });

    expect(response.statusCode).toBe(400);
    expect(consumeAttempt).not.toHaveBeenCalled();
  });

  it('fails closed when the injected durable attempt guard is unavailable', async () => {
    const auth = await register();
    throwAttemptError = true;
    const response = await prepare(auth.accessToken);

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'DATA_EXPORT_RATE_LIMIT_UNAVAILABLE' },
    });
    expect(consumeAttempt).toHaveBeenCalledTimes(1);
  });

  it('rate-limits before checking the current password', async () => {
    const auth = await register();
    attemptDecision = 'rate_limited';
    const response = await prepare(auth.accessToken, {
      ...validPayload,
      password: 'WrongPassword123!',
    });

    expect(response.statusCode).toBe(429);
    expect(response.json()).toMatchObject({
      error: { code: 'DATA_EXPORT_RATE_LIMITED' },
    });
  });

  it('rejects an incorrect current password with the existing bounded auth code', async () => {
    const auth = await register();
    const response = await prepare(auth.accessToken, {
      ...validPayload,
      password: 'WrongPassword123!',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_CREDENTIALS' },
    });
    expect(consumeAttempt).toHaveBeenCalledTimes(1);
  });

  it('returns only a bounded blocked response after valid re-verification', async () => {
    const auth = await register();
    const response = await prepare(auth.accessToken);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      dataExport: {
        schemaVersion: 1,
        format: 'json_v1',
        status: 'blocked',
        code: 'DATA_EXPORT_NOT_AVAILABLE',
        retryable: false,
        reusableAuthorization: false,
        selectedSurfaceIds: validPayload.surfaceIds,
      },
    });
    expect(consumeAttempt).toHaveBeenCalledTimes(1);

    const serialized = response.body;
    for (const forbidden of [
      email,
      validPayload.password,
      'users',
      'password_hash',
      'assembly_adapters_not_implemented',
      'private_object_keys',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
