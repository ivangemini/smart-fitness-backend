import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type {
  PasswordResetDelivery,
  PasswordResetDeliveryRequest,
} from '../src/services/auth/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runPasswordResetTests = baseDatabaseUrl ? describe : describe.skip;

const databaseName = 'smart_fitness_backend_password_reset_test';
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
  refreshToken: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

runPasswordResetTests('password reset lifecycle', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const deliveries: PasswordResetDeliveryRequest[] = [];
  const delivery: PasswordResetDelivery = {
    enabled: true,
    async send(request) {
      deliveries.push(request);
    },
  };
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
    apps.push(
      createApp({ config: testConfig, passwordResetDelivery: delivery }),
    );
  }, 120000);

  beforeEach(async () => {
    email = `reset-${randomUUID()}@example.com`;
    deliveries.length = 0;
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

  const register = async (deviceName = 'iPhone') => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Reset Test',
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const login = async (password: string, deviceName = 'iPad') =>
    app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        email,
        password,
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });

  const requestReset = () =>
    app().inject({
      method: 'POST',
      url: '/v1/auth/forgot-password',
      payload: { email },
    });

  it('returns the same accepted response for unknown and registered emails', async () => {
    const unknown = await requestReset();
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json()).toEqual({ accepted: true });
    expect(deliveries).toHaveLength(0);

    await register();
    const registered = await requestReset();
    expect(registered.statusCode).toBe(200);
    expect(registered.json()).toEqual({ accepted: true });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ email: email.toLowerCase() });
    expect(registered.body).not.toContain(deliveries[0]!.token);
  });

  it('applies a cooldown without disclosing it in the response', async () => {
    await register();
    const first = await requestReset();
    const second = await requestReset();

    expect(first.json()).toEqual({ accepted: true });
    expect(second.json()).toEqual({ accepted: true });
    expect(deliveries).toHaveLength(1);
  });

  it('rejects malformed, unknown, and expired tokens with one safe error code', async () => {
    await register();

    const malformed = await app().inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      payload: { token: 'too-short', newPassword: 'NewStrongPass456!' },
    });
    expect(malformed.statusCode).toBe(400);

    const unknown = await app().inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      payload: {
        token: 'A'.repeat(43),
        newPassword: 'NewStrongPass456!',
      },
    });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toMatchObject({
      error: { code: 'AUTH_PASSWORD_RESET_TOKEN_INVALID' },
    });

    await requestReset();
    await pool?.query(
      `update password_reset_tokens set expires_at = now() - interval '1 second';`,
    );
    const expired = await app().inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      payload: {
        token: deliveries[0]!.token,
        newPassword: 'NewStrongPass456!',
      },
    });
    expect(expired.statusCode).toBe(400);
    expect(expired.json()).toMatchObject({
      error: { code: 'AUTH_PASSWORD_RESET_TOKEN_INVALID' },
    });
  });

  it('changes the password, consumes every token, and revokes all sessions', async () => {
    const first = await register('iPhone');
    const secondLogin = await login('StrongPass123!', 'iPad');
    expect(secondLogin.statusCode).toBe(200);
    const second = secondLogin.json() as AuthEnvelope;

    await requestReset();
    const token = deliveries[0]!.token;
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      payload: { token, newPassword: 'NewStrongPass456!' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      success: true,
      requiresReauthentication: true,
    });

    for (const accessToken of [first.accessToken, second.accessToken]) {
      const me = await app().inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(me.statusCode).toBe(401);
      expect(me.json()).toMatchObject({
        error: { code: 'AUTH_SESSION_REVOKED' },
      });
    }

    for (const refreshToken of [first.refreshToken, second.refreshToken]) {
      const refresh = await app().inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken },
      });
      expect(refresh.statusCode).toBe(401);
    }

    expect((await login('StrongPass123!')).statusCode).toBe(401);
    expect((await login('NewStrongPass456!')).statusCode).toBe(200);

    const replay = await app().inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      payload: { token, newPassword: 'ThirdStrongPass789!' },
    });
    expect(replay.statusCode).toBe(400);
    expect(replay.json()).toMatchObject({
      error: { code: 'AUTH_PASSWORD_RESET_TOKEN_INVALID' },
    });
  });

  it('invalidates an undelivered token while preserving the generic response', async () => {
    await register();
    const failingDelivery: PasswordResetDelivery = {
      enabled: true,
      async send() {
        throw new Error('mail provider unavailable');
      },
    };
    const failingApp = createApp({
      config: testConfig,
      passwordResetDelivery: failingDelivery,
    });
    apps.push(failingApp);

    const response = await failingApp.inject({
      method: 'POST',
      url: '/v1/auth/forgot-password',
      payload: { email },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ accepted: true });

    const result = await pool?.query<{ count: string }>(
      `select count(*)::text as count from password_reset_tokens where consumed_at is not null;`,
    );
    expect(result?.rows[0]?.count).toBe('1');
  });
});
