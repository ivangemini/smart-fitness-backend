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
import type { DataAccessExportAuditPersister } from '../src/privacy/data-access-export-audit-integration.js';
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
  let auditMode: 'created' | 'replay' | 'conflict' | 'throw' = 'created';
  const consumeAttempt = vi.fn<DataAccessExportAttemptGuard>(async () => {
    if (throwAttemptError) throw new Error('rate-limit storage unavailable');
    return attemptDecision;
  });
  const persistAudit = vi.fn<DataAccessExportAuditPersister>(async () => {
    if (auditMode === 'throw') throw new Error('audit storage unavailable');
    if (auditMode === 'conflict') {
      return { status: 'conflict', code: 'idempotency_key_reused' };
    }
    return { status: auditMode };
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
        dataAccessExportRoutes: { consumeAttempt, persistAudit },
      }),
    );
    apps.push(createApp({ config: testConfig }));
  }, 120000);

  beforeEach(async () => {
    email = `data-export-${randomUUID()}@example.com`;
    attemptDecision = 'allowed';
    throwAttemptError = false;
    auditMode = 'created';
    consumeAttempt.mockClear();
    persistAudit.mockClear();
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

  const prepare = (
    accessToken: string,
    payload: unknown = validPayload,
    idempotencyKey?: string,
  ) =>
    enabledApp().inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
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

  it('requires an authenticated session before consuming an attempt or writing audit metadata', async () => {
    const response = await enabledApp().inject({
      method: 'POST',
      url: '/v1/privacy/data-access/export/prepare',
      payload: validPayload,
    });

    expect(response.statusCode).toBe(401);
    expect(consumeAttempt).not.toHaveBeenCalled();
    expect(persistAudit).not.toHaveBeenCalled();
  });

  it('rejects malformed or duplicate surfaces before consuming an attempt or writing audit metadata', async () => {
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
    expect(persistAudit).not.toHaveBeenCalled();
  });

  it('rejects malformed idempotency keys before consuming an attempt', async () => {
    const auth = await register();
    const response = await prepare(auth.accessToken, validPayload, 'short');

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: { code: 'DATA_EXPORT_IDEMPOTENCY_KEY_INVALID' },
    });
    expect(consumeAttempt).not.toHaveBeenCalled();
    expect(persistAudit).not.toHaveBeenCalled();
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
    expect(persistAudit).not.toHaveBeenCalled();
  });

  it('rate-limits before checking the current password or writing audit metadata', async () => {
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
    expect(persistAudit).not.toHaveBeenCalled();
  });

  it('rejects an incorrect current password without writing audit metadata', async () => {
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
    expect(persistAudit).not.toHaveBeenCalled();
  });

  it('writes bounded audit metadata after valid re-verification and still returns only the blocked response', async () => {
    const auth = await register();
    const rawKey = 'route-retry-key-0001';
    const response = await prepare(auth.accessToken, validPayload, rawKey);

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
    expect(persistAudit).toHaveBeenCalledTimes(1);

    const metadata = persistAudit.mock.calls[0]?.[0];
    expect(metadata).toMatchObject({
      format: 'json_v1',
      preparationSchemaVersion: 1,
      canonicalSurfaceIds: validPayload.surfaceIds,
      reusableAuthorizationStored: false,
    });
    expect(metadata?.userId).toBeTruthy();
    expect(metadata?.idempotencyKeyHash).toMatch(/^[a-f0-9]{64}$/);

    const serializedMetadata = JSON.stringify(metadata);
    expect(serializedMetadata).not.toContain(rawKey);
    expect(serializedMetadata).not.toContain(validPayload.password);

    const serializedResponse = response.body;
    for (const forbidden of [
      email,
      validPayload.password,
      rawKey,
      metadata?.userId ?? 'missing-user-id',
      metadata?.requestReference ?? 'missing-request-reference',
      metadata?.idempotencyKeyHash ?? 'missing-key-hash',
      'users',
      'password_hash',
      'private_object_keys',
    ]) {
      expect(serializedResponse).not.toContain(forbidden);
    }
  });

  it('maps an idempotent replay to the same bounded unavailable response', async () => {
    const auth = await register();
    auditMode = 'replay';
    const response = await prepare(
      auth.accessToken,
      validPayload,
      'route-retry-key-0002',
    );

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      dataExport: { code: 'DATA_EXPORT_NOT_AVAILABLE' },
    });
    expect(persistAudit).toHaveBeenCalledTimes(1);
  });

  it('maps same-key different-request conflicts without leaking audit identity', async () => {
    const auth = await register();
    auditMode = 'conflict';
    const rawKey = 'route-retry-key-0003';
    const response = await prepare(auth.accessToken, validPayload, rawKey);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: { code: 'DATA_EXPORT_IDEMPOTENCY_CONFLICT' },
    });
    expect(response.body).not.toContain(rawKey);
    const metadata = persistAudit.mock.calls[0]?.[0];
    expect(response.body).not.toContain(
      metadata?.requestReference ?? 'missing',
    );
    expect(response.body).not.toContain(
      metadata?.idempotencyKeyHash ?? 'missing',
    );
  });

  it('fails closed when durable audit persistence is unavailable', async () => {
    const auth = await register();
    auditMode = 'throw';
    const response = await prepare(auth.accessToken);

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'DATA_EXPORT_AUDIT_UNAVAILABLE' },
    });
    expect(response.body).not.toContain('audit storage unavailable');
  });
});
