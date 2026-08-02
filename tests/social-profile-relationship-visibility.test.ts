import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-visibility-access-secret-0000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-visibility-refresh-secret-000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_visibility_test';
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

type UserSession = {
  user: { id: string };
  accessToken: string;
};

runTests('social profile relationship visibility', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;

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
    apps.push(createApp({ config: testConfig }));
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      `truncate social_workout_posts, social_blocks, social_follow_requests,
       social_follows, social_profiles, sessions, devices, users
       restart identity cascade;`,
    );
  });

  afterAll(async () => {
    while (apps.length) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  const createUser = async (
    username: string,
    visibility: 'public' | 'private' = 'private',
  ): Promise<UserSession> => {
    const register = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${username}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: username,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(register.statusCode).toBe(200);
    const session = register.json() as UserSession;
    const profile = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(session.accessToken),
      payload: { username, displayName: username, visibility },
    });
    expect(profile.statusCode).toBe(200);
    return session;
  };

  it('lets a request recipient inspect a private requester before approval', async () => {
    const alice = await createUser('alice_private_requester');
    const bob = await createUser('bob_private_target');

    const request = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_private_target/follow',
      headers: auth(alice.accessToken),
    });
    expect(request.statusCode).toBe(200);

    const requesterView = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/alice_private_requester',
      headers: auth(bob.accessToken),
    });
    expect(requesterView.statusCode).toBe(200);
    expect(requesterView.json()).toMatchObject({
      profile: {
        username: 'alice_private_requester',
        visibility: 'private',
      },
      relationship: {
        incomingRequest: true,
        following: false,
      },
    });

    const approved = await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/alice_private_requester/approve',
      headers: auth(bob.accessToken),
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({
      relationship: { incomingRequest: false, followedBy: true },
    });
  });

  it('reveals only a viewer-owned block and keeps the reverse side generic', async () => {
    const alice = await createUser('alice_block_owner', 'public');
    const bob = await createUser('bob_block_target', 'public');

    const block = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_block_target/block',
      headers: auth(alice.accessToken),
    });
    expect(block.statusCode).toBe(200);

    const ownerView = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/bob_block_target',
      headers: auth(alice.accessToken),
    });
    expect(ownerView.statusCode).toBe(403);
    expect(ownerView.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_BLOCKED_BY_VIEWER' },
    });

    const reverseView = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/alice_block_owner',
      headers: auth(bob.accessToken),
    });
    expect(reverseView.statusCode).toBe(403);
    expect(reverseView.json()).toMatchObject({
      error: { code: 'SOCIAL_RELATION_BLOCKED' },
    });
  });
});
