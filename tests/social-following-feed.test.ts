import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-feed-access-secret-00000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-feed-refresh-secret-000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_feed_test';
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

type FeedPage = {
  items: Array<{
    id: string;
    author: { username: string; userId?: string };
    caption: string | null;
    workout: { schemaVersion: 1; title?: string };
    createdAt: string;
  }>;
  nextCursor: string | null;
};

runTests('social following feed', () => {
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

  const createUser = async (
    username: string,
    visibility: 'public' | 'private' = 'public',
  ): Promise<UserSession> => {
    const response = await app().inject({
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
    expect(response.statusCode).toBe(200);
    const session = response.json() as UserSession;
    const profile = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(session.accessToken),
      payload: { username, displayName: username, visibility },
    });
    expect(profile.statusCode).toBe(200);
    return session;
  };

  const insertFollow = async (
    followerUserId: string,
    followedUserId: string,
  ) => {
    await pool?.query(
      `insert into social_follows (follower_user_id, followed_user_id)
       values ($1, $2);`,
      [followerUserId, followedUserId],
    );
  };

  const insertBlock = async (blockerUserId: string, blockedUserId: string) => {
    await pool?.query(
      `insert into social_blocks (blocker_user_id, blocked_user_id)
       values ($1, $2);`,
      [blockerUserId, blockedUserId],
    );
  };

  const insertPost = async (input: {
    id: string;
    userId: string;
    title: string;
    createdAt: string;
    deleted?: boolean;
  }) => {
    await pool?.query(
      `insert into social_workout_posts (
         id, user_id, source_workout_revision, snapshot_version, snapshot,
         caption, idempotency_key, created_at, deleted_at
       ) values ($1, $2, 1, 1, $3::jsonb, $4, $5, $6, $7);`,
      [
        input.id,
        input.userId,
        JSON.stringify({ schemaVersion: 1, title: input.title }),
        `${input.title} caption`,
        `feed-${input.id}`,
        input.createdAt,
        input.deleted ? input.createdAt : null,
      ],
    );
  };

  it('returns only accepted, unblocked subscriptions in chronological order', async () => {
    const viewer = await createUser('feed_viewer');
    const publicAuthor = await createUser('feed_public');
    const privateAuthor = await createUser('feed_private', 'private');
    const unrelated = await createUser('feed_unrelated');
    const blockedByViewer = await createUser('feed_blocked_by_viewer');
    const blocksViewer = await createUser('feed_blocks_viewer');

    await insertFollow(viewer.user.id, publicAuthor.user.id);
    await insertFollow(viewer.user.id, privateAuthor.user.id);
    await insertFollow(viewer.user.id, blockedByViewer.user.id);
    await insertFollow(viewer.user.id, blocksViewer.user.id);
    await insertBlock(viewer.user.id, blockedByViewer.user.id);
    await insertBlock(blocksViewer.user.id, viewer.user.id);

    await insertPost({
      id: '00000000-0000-4000-8000-000000000001',
      userId: publicAuthor.user.id,
      title: 'Older public',
      createdAt: '2026-07-31T08:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000002',
      userId: privateAuthor.user.id,
      title: 'Newer private',
      createdAt: '2026-07-31T09:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000003',
      userId: unrelated.user.id,
      title: 'Unrelated',
      createdAt: '2026-07-31T10:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000004',
      userId: viewer.user.id,
      title: 'Own post',
      createdAt: '2026-07-31T11:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000005',
      userId: blockedByViewer.user.id,
      title: 'Viewer block',
      createdAt: '2026-07-31T12:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000006',
      userId: blocksViewer.user.id,
      title: 'Reverse block',
      createdAt: '2026-07-31T13:00:00.000Z',
    });
    await insertPost({
      id: '00000000-0000-4000-8000-000000000007',
      userId: publicAuthor.user.id,
      title: 'Deleted',
      createdAt: '2026-07-31T14:00:00.000Z',
      deleted: true,
    });

    const firstResponse = await app().inject({
      method: 'GET',
      url: '/v1/social/feed?limit=1',
      headers: auth(viewer.accessToken),
    });
    expect(firstResponse.statusCode).toBe(200);
    const first = firstResponse.json() as FeedPage;
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({
      id: '00000000-0000-4000-8000-000000000002',
      author: { username: 'feed_private' },
      workout: { schemaVersion: 1, title: 'Newer private' },
    });
    expect(first.items[0]?.author.userId).toBeUndefined();
    expect(first.nextCursor).not.toBeNull();

    const secondResponse = await app().inject({
      method: 'GET',
      url: `/v1/social/feed?limit=1&cursor=${first.nextCursor}`,
      headers: auth(viewer.accessToken),
    });
    expect(secondResponse.statusCode).toBe(200);
    const second = secondResponse.json() as FeedPage;
    expect(second.items.map((item) => item.id)).toEqual([
      '00000000-0000-4000-8000-000000000001',
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it('returns an empty page without subscriptions', async () => {
    const viewer = await createUser('empty_feed_viewer');
    const response = await app().inject({
      method: 'GET',
      url: '/v1/social/feed?limit=20',
      headers: auth(viewer.accessToken),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it('fails closed for malformed feed cursors', async () => {
    const viewer = await createUser('bad_feed_cursor');
    const response = await app().inject({
      method: 'GET',
      url: '/v1/social/feed?cursor=not-a-cursor',
      headers: auth(viewer.accessToken),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_INVALID_CURSOR' },
    });
  });
});
