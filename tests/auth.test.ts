import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import { loadAuthSettings } from '../src/lib/auth-settings.js';
import { createJwt } from '../src/lib/jwt.js';
import { createAuthService } from '../src/services/auth/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runAuthTests = baseDatabaseUrl ? describe : describe.skip;

const authDatabaseName = 'smart_fitness_backend_auth_test';
const authDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (authDatabaseUrl) {
  authDatabaseUrl.pathname = `/${authDatabaseName}`;
}

if (adminDatabaseUrl) {
  adminDatabaseUrl.pathname = '/postgres';
}

const authSecrets = {
  access: 'test-access-secret-00000000000000000000000000000001',
  refresh: 'test-refresh-secret-00000000000000000000000000000002',
};

process.env.AUTH_ACCESS_TOKEN_SECRET = authSecrets.access;
process.env.AUTH_REFRESH_TOKEN_SECRET = authSecrets.refresh;
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

type AuthResponse = {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    createdAt: string;
    updatedAt: string;
  };
  device: {
    id: string;
    userId: string;
    deviceName: string;
    platform: string;
    appVersion: string;
    lastSeenAt: string;
  };
  session: {
    id: string;
    userId: string;
    deviceId: string;
    expiresAt: string;
    revokedAt: string | null;
  };
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
};

type TestPayload = {
  email: string;
  password: string;
  displayName?: string;
  avatarUrl?: string | null;
  deviceName: string;
  platform: string;
  appVersion: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: authDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

const readAuthResponse = (
  response: Awaited<ReturnType<ReturnType<typeof createApp>['inject']>>,
) => response.json() as AuthResponse;

runAuthTests('auth foundation', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const authPool = authDatabaseUrl
    ? new Pool({ connectionString: authDatabaseUrl.toString() })
    : null;
  const appDb = () => (apps[0] as unknown as { db: Database }).db;

  let currentEmail = '';

  beforeAll(async () => {
    if (!adminPool || !authPool || !authDatabaseUrl) {
      return;
    }

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [authDatabaseName],
    );

    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${authDatabaseName};`);
    }

    await authPool.query(
      'drop schema if exists public cascade; create schema public;',
    );

    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: authDatabaseUrl.toString(),
      },
      stdio: 'inherit',
    });

    const app = createApp({ config: testConfig });
    apps.push(app);
  }, 120000);

  beforeEach(async () => {
    currentEmail = `alice-${randomUUID()}@example.com`;
    if (!authPool) {
      return;
    }

    await authPool.query(
      'truncate sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }

    await authPool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) {
      throw new Error('Test app was not initialized');
    }
    return instance;
  };

  const payload = (overrides: Partial<TestPayload> = {}): TestPayload => ({
    email: currentEmail,
    password: 'StrongPass123!',
    displayName: 'Alice',
    deviceName: 'iPhone 15',
    platform: 'ios',
    appVersion: '1.0.0',
    ...overrides,
  });

  const register = async (overrides: Partial<TestPayload> = {}) => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: payload(overrides),
    });
    return { response, body: readAuthResponse(response) };
  };

  const login = async (overrides: Partial<TestPayload> = {}) => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: payload(overrides),
    });
    return { response, body: readAuthResponse(response) };
  };

  const me = async (token: string) =>
    app().inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });

  const refresh = async (token: string) =>
    app().inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: token },
    });

  const logout = async (token?: string) =>
    app().inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    });

  it('registers a user and returns tokens', async () => {
    const { response, body } = await register();

    expect(response.statusCode).toBe(200);
    expect(body.user.email).toBe(currentEmail);
    expect(body.user.displayName).toBe('Alice');
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
  });

  it('normalizes the registered email to lowercase', async () => {
    const { body } = await register({
      email: `ALICE-${randomUUID().toUpperCase()}@EXAMPLE.COM`,
    });
    expect(body.user.email).toBe(body.user.email.toLowerCase());
  });

  it('rejects duplicate email registration', async () => {
    await register();
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: payload({ password: 'AnotherStrongPass123!' }),
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_EMAIL_ALREADY_EXISTS' },
    });
  });

  it('logs in successfully', async () => {
    await register();
    const { response, body } = await login();

    expect(response.statusCode).toBe(200);
    expect(body.tokenType).toBe('Bearer');
    expect(body.user.email).toBe(currentEmail);
    expect(body.session.userId).toBe(body.user.id);
  });

  it('rejects login with a wrong password', async () => {
    await register();
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: payload({ password: 'WrongPassword123!' }),
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_CREDENTIALS' },
    });
  });

  it('rejects login for an unknown email', async () => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: payload({ email: `ghost-${randomUUID()}@example.com` }),
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_CREDENTIALS' },
    });
  });

  it('returns the current user via /me', async () => {
    await register({ displayName: 'Alice Example' });
    const { body } = await login();
    const response = await me(body.accessToken);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      user: { email: currentEmail, displayName: 'Alice Example' },
    });
  });

  it('rejects /me with an invalid JWT', async () => {
    const response = await me('not-a-jwt');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_TOKEN' },
    });
  });

  it('rejects /me with a token signed for the past', async () => {
    await register();
    const { body } = await login();
    const settings = loadAuthSettings();
    const accessToken = createJwt({
      secret: settings.accessTokenSecret,
      type: 'access',
      subject: body.user.id,
      sessionId: body.session.id,
      deviceId: body.device.id,
      issuer: settings.issuer,
      audience: settings.audience,
      ttlSeconds: 1,
      issuedAt: Math.floor(Date.now() / 1000) - 3600,
    });

    const response = await me(accessToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_TOKEN_EXPIRED' },
    });
  });

  it('refreshes tokens successfully', async () => {
    await register();
    const { body } = await login();
    const response = await refresh(body.refreshToken);
    const refreshed = readAuthResponse(response);

    expect(response.statusCode).toBe(200);
    expect(refreshed.session.id).toBe(body.session.id);
    expect(refreshed.refreshToken).not.toBe(body.refreshToken);
    expect(refreshed.accessToken).not.toBe(body.accessToken);
  });

  it('rejects refresh with an invalid JWT', async () => {
    const response = await refresh('bad.jwt.value');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_INVALID_TOKEN' },
    });
  });

  it('rejects refresh with an expired token', async () => {
    await register();
    const { body } = await login();
    const settings = loadAuthSettings();
    const expiredRefreshToken = createJwt({
      secret: settings.refreshTokenSecret,
      type: 'refresh',
      subject: body.user.id,
      sessionId: body.session.id,
      deviceId: body.device.id,
      issuer: settings.issuer,
      audience: settings.audience,
      ttlSeconds: 1,
      issuedAt: Math.floor(Date.now() / 1000) - 3600,
    });

    const response = await refresh(expiredRefreshToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_TOKEN_EXPIRED' },
    });
  });

  it('logs out the current session', async () => {
    await register();
    const { body } = await login();
    const response = await logout(body.accessToken);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });
  });

  it('rejects logout without a bearer token', async () => {
    const response = await logout();
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_MISSING_TOKEN' },
    });
  });

  it('rejects an access token after logout', async () => {
    await register();
    const { body } = await login();
    await logout(body.accessToken);

    const response = await me(body.accessToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_SESSION_REVOKED' },
    });
  });

  it('rejects refresh after logout', async () => {
    await register();
    const { body } = await login();
    await logout(body.accessToken);

    const response = await refresh(body.refreshToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_SESSION_REVOKED' },
    });
  });

  it('creates distinct devices for multiple logins', async () => {
    await register();
    const first = await login({ deviceName: 'iPhone 15' });
    const second = await login({ deviceName: 'iPad Pro' });

    expect(first.body.device.id).not.toBe(second.body.device.id);
    const { rows } = await authPool!.query<{ count: string }>(
      'select count(*)::text as count from devices where user_id = $1;',
      [first.body.user.id],
    );
    expect(Number(rows[0]?.count)).toBe(2);
  });

  it('revokes all sessions for a user', async () => {
    await register();
    const first = await login({ deviceName: 'iPhone 15' });
    const second = await login({ deviceName: 'iPad Pro' });
    const auth = createAuthService(appDb());

    const revokedCount = await auth.revokeAllSessions(first.body.user.id);
    expect(revokedCount).toBe(3);

    const firstMe = await me(first.body.accessToken);
    const secondMe = await me(second.body.accessToken);
    expect(firstMe.statusCode).toBe(401);
    expect(secondMe.statusCode).toBe(401);
  });

  it('rejects access to /me after all sessions were revoked', async () => {
    await register();
    const first = await login({ deviceName: 'Phone A' });
    const auth = createAuthService(appDb());

    await auth.revokeAllSessions(first.body.user.id);

    const response = await me(first.body.accessToken);
    expect(response.statusCode).toBe(401);
  });

  it('returns consistent token envelope on register', async () => {
    const { body } = await register();
    expect(body.tokenType).toBe('Bearer');
    expect(body.session.userId).toBe(body.user.id);
    expect(body.session.deviceId).toBe(body.device.id);
  });

  it('returns consistent token envelope on login', async () => {
    await register();
    const { body } = await login();
    expect(body.tokenType).toBe('Bearer');
    expect(body.session.userId).toBe(body.user.id);
    expect(body.session.deviceId).toBe(body.device.id);
  });

  it('returns consistent token envelope on refresh', async () => {
    await register();
    const { body } = await login();
    const response = await refresh(body.refreshToken);
    const refreshedBody = readAuthResponse(response);
    expect(refreshedBody.tokenType).toBe('Bearer');
    expect(refreshedBody.session.id).toBe(body.session.id);
  });

  it('preserves the authenticated user profile on /me', async () => {
    await register({ displayName: 'Alice Example' });
    const { body } = await login();
    const response = await me(body.accessToken);
    const payload = response.json() as {
      user: { displayName: string | null; email: string };
    };

    expect(response.statusCode).toBe(200);
    expect(payload.user.email).toBe(currentEmail);
    expect(payload.user.displayName).toBe('Alice Example');
  });
});
