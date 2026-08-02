import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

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

const baseDatabaseUrl = process.env.DATABASE_URL;
const runProfileTests = baseDatabaseUrl ? describe : describe.skip;

const profileDatabaseName = 'smart_fitness_backend_profile_test';
const profileDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (profileDatabaseUrl) {
  profileDatabaseUrl.pathname = `/${profileDatabaseName}`;
}

if (adminDatabaseUrl) {
  adminDatabaseUrl.pathname = '/postgres';
}

type AuthEnvelope = {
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

type ProfileEnvelope = {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    createdAt: string;
    updatedAt: string;
  };
};

type TestPayload = {
  email: string;
  password: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  deviceName: string;
  platform: string;
  appVersion: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: profileDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

const readJson = <T>(
  response: Awaited<ReturnType<ReturnType<typeof createApp>['inject']>>,
) => response.json() as Promise<T>;

runProfileTests('user profile api', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const profilePool = profileDatabaseUrl
    ? new Pool({ connectionString: profileDatabaseUrl.toString() })
    : null;

  let currentEmail = '';

  beforeAll(async () => {
    if (!adminPool || !profilePool || !profileDatabaseUrl) {
      return;
    }

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [profileDatabaseName],
    );

    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${profileDatabaseName};`);
    }

    await profilePool.query(
      'drop schema if exists public cascade; create schema public;',
    );

    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: profileDatabaseUrl.toString(),
      },
      stdio: 'inherit',
    });

    apps.push(createApp({ config: testConfig }));
  }, 120000);

  beforeEach(async () => {
    currentEmail = `alice-${randomUUID()}@example.com`;
    if (!profilePool) {
      return;
    }

    await profilePool.query(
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

    await profilePool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) {
      throw new Error('Profile test app was not initialized');
    }
    return instance;
  };

  const authHeader = (token?: string) =>
    token ? { authorization: `Bearer ${token}` } : undefined;

  const payload = (overrides: Partial<TestPayload> = {}): TestPayload => ({
    email: currentEmail,
    password: 'StrongPass123!',
    displayName: 'Alice',
    avatarUrl: 'https://example.com/avatar.png',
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
    return { response, body: await readJson<AuthEnvelope>(response) };
  };

  const getProfile = async (token?: string) =>
    app().inject({
      method: 'GET',
      url: '/v1/user',
      headers: authHeader(token),
    });

  const patchProfile = async (
    token: string | undefined,
    body: Record<string, unknown>,
  ) =>
    app().inject({
      method: 'PATCH',
      url: '/v1/user',
      headers: authHeader(token),
      payload: body,
    });

  it('returns the authenticated user profile', async () => {
    const { body } = await register();
    const response = await getProfile(body.accessToken);
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.email).toBe(currentEmail);
    expect(profile.user.displayName).toBe('Alice');
    expect(profile.user.avatarUrl).toBe('https://example.com/avatar.png');
  });

  it('rejects unauthenticated GET /v1/user', async () => {
    const response = await getProfile();

    expect(response.statusCode).toBe(401);
  });

  it('rejects GET /v1/user with an invalid JWT', async () => {
    const response = await getProfile('not-a-jwt');

    expect(response.statusCode).toBe(401);
  });

  it('updates displayName on PATCH /v1/user', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: 'New Alice',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.displayName).toBe('New Alice');
  });

  it('updates avatarUrl on PATCH /v1/user', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      avatarUrl: 'https://example.com/new.png',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.avatarUrl).toBe('https://example.com/new.png');
  });

  it('updates both profile fields in one PATCH', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: 'Updated Alice',
      avatarUrl: 'https://example.com/updated.png',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.displayName).toBe('Updated Alice');
    expect(profile.user.avatarUrl).toBe('https://example.com/updated.png');
  });

  it('allows clearing displayName with null', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: null,
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.displayName).toBeNull();
  });

  it('allows clearing avatarUrl with null', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, { avatarUrl: null });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.avatarUrl).toBeNull();
  });

  it('persists profile updates across GET requests', async () => {
    const { body } = await register();
    await patchProfile(body.accessToken, {
      displayName: 'Persisted Name',
      avatarUrl: 'https://example.com/persisted.png',
    });

    const response = await getProfile(body.accessToken);
    const profile = await readJson<ProfileEnvelope>(response);

    expect(profile.user.displayName).toBe('Persisted Name');
    expect(profile.user.avatarUrl).toBe('https://example.com/persisted.png');
  });

  it('rejects invalid displayName type', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, { displayName: 123 });

    expect(response.statusCode).toBe(400);
  });

  it('rejects invalid avatarUrl value', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      avatarUrl: 'not-a-url',
    });

    expect(response.statusCode).toBe(400);
  });

  it('rejects empty displayName', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: '   ',
    });

    expect(response.statusCode).toBe(400);
  });

  it('ignores unknown fields when a valid update is present', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: 'Known Field',
      userId: randomUUID(),
      ownerId: randomUUID(),
      accountId: randomUUID(),
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.displayName).toBe('Known Field');
  });

  it('rejects a body with only unknown fields', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      userId: randomUUID(),
      ownerId: randomUUID(),
    });

    expect(response.statusCode).toBe(400);
  });

  it('enforces ownership from the JWT, not the body', async () => {
    const userA = await register({ displayName: 'Owner A' });
    currentEmail = `other-${randomUUID()}@example.com`;
    const userB = await register({ displayName: 'Owner B' });

    const response = await patchProfile(userA.body.accessToken, {
      displayName: 'Hijacked',
      userId: userB.body.user.id,
      ownerId: userB.body.user.id,
      accountId: userB.body.user.id,
    });
    const updatedA = await readJson<ProfileEnvelope>(response);
    const readB = await getProfile(userB.body.accessToken).then((r) =>
      readJson<ProfileEnvelope>(r),
    );

    expect(response.statusCode).toBe(200);
    expect(updatedA.user.displayName).toBe('Hijacked');
    expect(readB.user.displayName).toBe('Owner B');
  });

  it('rejects PATCH /v1/user without auth', async () => {
    const response = await patchProfile(undefined, { displayName: 'Nope' });

    expect(response.statusCode).toBe(401);
  });

  it('rejects PATCH /v1/user with invalid JWT', async () => {
    const response = await patchProfile('bad-token', { displayName: 'Nope' });

    expect(response.statusCode).toBe(401);
  });

  it('rejects PATCH /v1/user with no valid fields', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {});

    expect(response.statusCode).toBe(400);
  });

  it('keeps the profile response envelope stable on GET', async () => {
    const { body } = await register();
    const response = await getProfile(body.accessToken);
    const profile = await readJson<ProfileEnvelope>(response);

    expect(Object.keys(profile)).toEqual(['user']);
  });

  it('keeps the profile response envelope stable on PATCH', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: 'Envelope Check',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(Object.keys(profile)).toEqual(['user']);
  });

  it('returns timestamps in ISO format', async () => {
    const { body } = await register();
    const response = await getProfile(body.accessToken);
    const profile = await readJson<ProfileEnvelope>(response);

    expect(() => new Date(profile.user.createdAt).toISOString()).not.toThrow();
    expect(() => new Date(profile.user.updatedAt).toISOString()).not.toThrow();
  });

  it('keeps email immutable during profile updates', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      email: 'malicious@example.com',
      displayName: 'Still Me',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.email).toBe(currentEmail);
  });

  it('preserves avatarUrl when only displayName changes', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      displayName: 'Partial Only',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.displayName).toBe('Partial Only');
    expect(profile.user.avatarUrl).toBe('https://example.com/avatar.png');
  });

  it('preserves displayName when only avatarUrl changes', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      avatarUrl: 'https://example.com/only-avatar.png',
    });
    const profile = await readJson<ProfileEnvelope>(response);

    expect(response.statusCode).toBe(200);
    expect(profile.user.avatarUrl).toBe('https://example.com/only-avatar.png');
    expect(profile.user.displayName).toBe('Alice');
  });

  it('rejects PATCH /v1/user when every field is stripped away', async () => {
    const { body } = await register();
    const response = await patchProfile(body.accessToken, {
      unknownField: 'value',
    });

    expect(response.statusCode).toBe(400);
  });
});
