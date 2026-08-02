import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-list-access-secret-00000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-list-refresh-secret-000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_lists_test';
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

type SocialListPage = {
  schemaVersion: 1;
  items: Array<{
    profile: { username: string };
    createdAt: string;
  }>;
  nextCursor: string | null;
};

runTests('social relationship lists', () => {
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

  const auth = (accessToken: string) => ({
    authorization: `Bearer ${accessToken}`,
  });

  const registerUser = async (label: string): Promise<UserSession> => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${label}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: label,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as UserSession;
  };

  const createUser = async (
    username: string,
    visibility: 'public' | 'private' = 'public',
  ): Promise<UserSession> => {
    const session = await registerUser(username);
    const profile = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(session.accessToken),
      payload: { username, displayName: username, visibility },
    });
    expect(profile.statusCode).toBe(200);
    return session;
  };

  const follow = async (session: UserSession, username: string) => {
    const response = await app().inject({
      method: 'POST',
      url: `/v1/social/profiles/${username}/follow`,
      headers: auth(session.accessToken),
    });
    expect(response.statusCode).toBe(200);
    return response;
  };

  const list = async (
    session: UserSession,
    path: string,
  ): Promise<SocialListPage> => {
    const response = await app().inject({
      method: 'GET',
      url: path,
      headers: auth(session.accessToken),
    });
    expect(response.statusCode).toBe(200);
    return response.json() as SocialListPage;
  };

  it('paginates followers and following without duplicates', async () => {
    const alice = await createUser('alice_lists');
    const bob = await createUser('bob_lists');
    const carol = await createUser('carol_lists');

    await follow(bob, 'alice_lists');
    await follow(carol, 'alice_lists');
    await follow(alice, 'bob_lists');
    await follow(alice, 'carol_lists');

    const first = await list(alice, '/v1/social/followers?limit=1');
    expect(first.schemaVersion).toBe(1);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();

    const second = await list(
      alice,
      `/v1/social/followers?limit=1&cursor=${first.nextCursor}`,
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();

    const followerNames = [...first.items, ...second.items].map(
      (item) => item.profile.username,
    );
    expect(new Set(followerNames)).toEqual(
      new Set(['bob_lists', 'carol_lists']),
    );
    expect(new Set(followerNames).size).toBe(2);
    expect(
      [...first.items, ...second.items].every(
        (item) => !Number.isNaN(Date.parse(item.createdAt)),
      ),
    ).toBe(true);

    const following = await list(alice, '/v1/social/following?limit=50');
    expect(following.items.map((item) => item.profile.username)).toEqual(
      expect.arrayContaining(['bob_lists', 'carol_lists']),
    );
    expect(following.nextCursor).toBeNull();
  });

  it('lists incoming and outgoing requests and updates after approval', async () => {
    const alice = await createUser('alice_private_list', 'private');
    const bob = await createUser('bob_request_list');
    const carol = await createUser('carol_request_list');

    await follow(bob, 'alice_private_list');
    await follow(carol, 'alice_private_list');

    const incoming = await list(
      alice,
      '/v1/social/follow-requests/incoming?limit=50',
    );
    expect(incoming.items.map((item) => item.profile.username)).toEqual(
      expect.arrayContaining(['bob_request_list', 'carol_request_list']),
    );

    const outgoing = await list(
      bob,
      '/v1/social/follow-requests/outgoing?limit=50',
    );
    expect(outgoing.items.map((item) => item.profile.username)).toEqual([
      'alice_private_list',
    ]);

    const approved = await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/bob_request_list/approve',
      headers: auth(alice.accessToken),
    });
    expect(approved.statusCode).toBe(200);

    const remainingIncoming = await list(
      alice,
      '/v1/social/follow-requests/incoming?limit=50',
    );
    expect(
      remainingIncoming.items.map((item) => item.profile.username),
    ).toEqual(['carol_request_list']);

    const followers = await list(alice, '/v1/social/followers?limit=50');
    expect(followers.items.map((item) => item.profile.username)).toContain(
      'bob_request_list',
    );
    const clearedOutgoing = await list(
      bob,
      '/v1/social/follow-requests/outgoing?limit=50',
    );
    expect(clearedOutgoing.items).toEqual([]);
  });

  it('rejects malformed cursors with a stable error code', async () => {
    const alice = await createUser('alice_bad_cursor');
    const response = await app().inject({
      method: 'GET',
      url: '/v1/social/followers?cursor=not-a-cursor',
      headers: auth(alice.accessToken),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_RELATION_LIST_INVALID_CURSOR' },
    });
  });

  it('requires a social profile before creating follows or requests', async () => {
    const anonymous = await registerUser('profileless');
    await createUser('target_with_profile');

    const response = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/target_with_profile/follow',
      headers: auth(anonymous.accessToken),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_REQUIRED' },
    });
  });
});
