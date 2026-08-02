import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runPasswordTests = baseDatabaseUrl ? describe : describe.skip;

const databaseName = 'smart_fitness_backend_change_password_test';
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

runPasswordTests('authenticated password change', () => {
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
    email = `password-${randomUUID()}@example.com`;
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
        displayName: 'Password Test',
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

  it('requires authentication', async () => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/change-password',
      payload: {
        currentPassword: 'StrongPass123!',
        newPassword: 'NewStrongPass456!',
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an incorrect current password without changing credentials', async () => {
    const auth = await register();
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/change-password',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        currentPassword: 'WrongPassword123!',
        newPassword: 'NewStrongPass456!',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_CREDENTIALS' },
    });
    expect((await login('StrongPass123!')).statusCode).toBe(200);
    expect((await login('NewStrongPass456!')).statusCode).toBe(401);
  });

  it('rejects reuse of the current password', async () => {
    const auth = await register();
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/change-password',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        currentPassword: 'StrongPass123!',
        newPassword: 'StrongPass123!',
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it('changes the password, revokes all sessions, and requires a new login', async () => {
    const first = await register('iPhone');
    const secondLogin = await login('StrongPass123!', 'iPad');
    expect(secondLogin.statusCode).toBe(200);
    const second = secondLogin.json() as AuthEnvelope;

    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/change-password',
      headers: { authorization: `Bearer ${first.accessToken}` },
      payload: {
        currentPassword: 'StrongPass123!',
        newPassword: 'NewStrongPass456!',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      success: true,
      requiresReauthentication: true,
    });

    for (const token of [first.accessToken, second.accessToken]) {
      const me = await app().inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { authorization: `Bearer ${token}` },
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
  });
});
