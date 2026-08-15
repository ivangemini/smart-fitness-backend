import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runSessionTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_session_management_test';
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
  session: { id: string };
};

type SessionList = {
  sessions: Array<{
    id: string;
    deviceName: string;
    platform: string;
    appVersion: string;
    isCurrent: boolean;
  }>;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

runSessionTests('session management', () => {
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
    email = `sessions-${randomUUID()}@example.com`;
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
        displayName: 'Session Test',
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const login = async (deviceName: string) => {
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

  it('rejects concurrent refresh reuse', async () => {
    const auth = await register();
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        app().inject({
          method: 'POST',
          url: '/v1/auth/refresh',
          payload: { refreshToken: auth.refreshToken },
        }),
      ),
    );
    const successes = responses.filter(
      (response) => response.statusCode === 200,
    );
    const rejected = responses.filter(
      (response) => response.statusCode === 401,
    );

    expect(successes).toHaveLength(1);
    expect(rejected).toHaveLength(7);

    const replay = await app().inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: auth.refreshToken },
    });
    expect(replay.statusCode).toBe(401);
  });

  it('lists only the authenticated user sessions and marks the current one', async () => {
    const first = await register('iPhone');
    const second = await login('iPad');

    const response = await app().inject({
      method: 'GET',
      url: '/v1/auth/sessions',
      headers: { authorization: `Bearer ${second.accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    const payload = response.json() as SessionList;
    expect(payload.sessions).toHaveLength(2);
    expect(
      payload.sessions.find((item) => item.id === second.session.id)?.isCurrent,
    ).toBe(true);
    expect(
      payload.sessions.find((item) => item.id === first.session.id)?.isCurrent,
    ).toBe(false);
    expect(payload.sessions.map((item) => item.deviceName).sort()).toEqual([
      'iPad',
      'iPhone',
    ]);
  });

  it('does not list an expired non-current session as active', async () => {
    const expired = await register('Old iPhone');
    const current = await login('Current iPhone');

    await pool?.query('update sessions set expires_at = $1 where id = $2;', [
      new Date(Date.now() - 60_000),
      expired.session.id,
    ]);

    const response = await app().inject({
      method: 'GET',
      url: '/v1/auth/sessions',
      headers: { authorization: `Bearer ${current.accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    const payload = response.json() as SessionList;
    expect(payload.sessions.map((item) => item.id)).toEqual([
      current.session.id,
    ]);
    expect(payload.sessions[0]?.isCurrent).toBe(true);
  });

  it('revokes one owned non-current session without affecting the current session', async () => {
    const first = await register('iPhone');
    const second = await login('iPad');

    const response = await app().inject({
      method: 'DELETE',
      url: `/v1/auth/sessions/${first.session.id}`,
      headers: { authorization: `Bearer ${second.accessToken}` },
    });
    expect(response.statusCode).toBe(200);

    const firstMe = await app().inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${first.accessToken}` },
    });
    expect(firstMe.statusCode).toBe(401);

    const secondMe = await app().inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${second.accessToken}` },
    });
    expect(secondMe.statusCode).toBe(200);
  });

  it('rejects attempts to revoke the current session through the remote-session endpoint', async () => {
    const auth = await register();
    const response = await app().inject({
      method: 'DELETE',
      url: `/v1/auth/sessions/${auth.session.id}`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_CURRENT_SESSION_REQUIRES_LOGOUT' },
    });
  });

  it('revokes all other sessions and preserves the current one', async () => {
    const first = await register('iPhone');
    const second = await login('iPad');
    const third = await login('Mac');

    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/sessions/revoke-others',
      headers: { authorization: `Bearer ${third.accessToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true, revokedCount: 2 });

    for (const token of [first.accessToken, second.accessToken]) {
      const me = await app().inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(me.statusCode).toBe(401);
    }

    const currentMe = await app().inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${third.accessToken}` },
    });
    expect(currentMe.statusCode).toBe(200);
  });
});
