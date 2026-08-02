import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-reaction-access-secret-0000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-reaction-refresh-secret-000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_reactions_test';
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
  user: { id: string; email: string };
  accessToken: string;
};

type ReactionDto = {
  schemaVersion: 1;
  reacted: boolean;
  reactionCount: number;
};

runTests('social workout reactions', () => {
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
      `truncate social_workout_reactions, social_workout_posts, social_blocks,
       social_follow_requests, social_follows, social_profiles, sessions,
       devices, users restart identity cascade;`,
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
    options: {
      createProfile?: boolean;
      visibility?: 'public' | 'private';
    } = {},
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
    if (options.createProfile !== false) {
      const profile = await app().inject({
        method: 'PUT',
        url: '/v1/social/profile',
        headers: auth(session.accessToken),
        payload: {
          username,
          displayName: username,
          visibility: options.visibility ?? 'public',
        },
      });
      expect(profile.statusCode).toBe(200);
    }
    return session;
  };

  const createPost = async (author: UserSession): Promise<string> => {
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_posts
       (user_id, source_workout_revision, snapshot_version, snapshot,
        caption, idempotency_key)
       values ($1, 1, 1, '{"schemaVersion":1,"title":"Public workout"}'::jsonb,
        'Public caption', $2)
       returning id;`,
      [author.user.id, `reaction-post-${randomUUID()}`],
    );
    const postId = rows[0]?.id;
    if (!postId) throw new Error('Failed to create social workout post');
    return postId;
  };

  const requestReaction = (
    method: 'GET' | 'PUT' | 'DELETE',
    user: UserSession,
    postId: string,
  ) =>
    app().inject({
      method,
      url: `/v1/social/workout-posts/${postId}/reaction`,
      headers: auth(user.accessToken),
    });

  const readReaction = (response: { json(): unknown }): ReactionDto =>
    (response.json() as { reaction: ReactionDto }).reaction;

  it('requires authentication and a social profile for reaction writes', async () => {
    const author = await createUser('reaction_author');
    const viewer = await createUser('reaction_viewer_no_profile', {
      createProfile: false,
    });
    const postId = await createPost(author);

    const unauthenticated = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}/reaction`,
    });
    expect(unauthenticated.statusCode).toBe(401);

    const readable = await requestReaction('GET', viewer, postId);
    expect(readable.statusCode).toBe(200);
    expect(readReaction(readable)).toEqual({
      schemaVersion: 1,
      reacted: false,
      reactionCount: 0,
    });

    for (const method of ['PUT', 'DELETE'] as const) {
      const write = await requestReaction(method, viewer, postId);
      expect(write.statusCode).toBe(409);
      expect(write.json()).toMatchObject({
        error: { code: 'SOCIAL_PROFILE_REQUIRED' },
      });
    }
  });

  it('adds and removes one reaction per user with idempotent counts', async () => {
    const author = await createUser('reaction_count_author');
    const alice = await createUser('reaction_count_alice');
    const bob = await createUser('reaction_count_bob');
    const postId = await createPost(author);

    const initial = await requestReaction('GET', alice, postId);
    expect(readReaction(initial)).toEqual({
      schemaVersion: 1,
      reacted: false,
      reactionCount: 0,
    });

    const first = await requestReaction('PUT', alice, postId);
    const replay = await requestReaction('PUT', alice, postId);
    expect(readReaction(first)).toEqual({
      schemaVersion: 1,
      reacted: true,
      reactionCount: 1,
    });
    expect(readReaction(replay)).toEqual(readReaction(first));

    const secondUser = await requestReaction('PUT', bob, postId);
    expect(readReaction(secondUser)).toEqual({
      schemaVersion: 1,
      reacted: true,
      reactionCount: 2,
    });

    const aliceState = await requestReaction('GET', alice, postId);
    const authorState = await requestReaction('GET', author, postId);
    expect(readReaction(aliceState)).toMatchObject({
      reacted: true,
      reactionCount: 2,
    });
    expect(readReaction(authorState)).toMatchObject({
      reacted: false,
      reactionCount: 2,
    });

    const removed = await requestReaction('DELETE', alice, postId);
    const removedReplay = await requestReaction('DELETE', alice, postId);
    expect(readReaction(removed)).toEqual({
      schemaVersion: 1,
      reacted: false,
      reactionCount: 1,
    });
    expect(readReaction(removedReplay)).toEqual(readReaction(removed));

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_workout_reactions where post_id = $1;',
      [postId],
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it('enforces private follows and clears cross-user reactions on either block direction', async () => {
    const privateAuthor = await createUser('reaction_private_author', {
      visibility: 'private',
    });
    const viewer = await createUser('reaction_private_viewer');
    const privatePostId = await createPost(privateAuthor);

    const privateRead = await requestReaction('GET', viewer, privatePostId);
    const privateWrite = await requestReaction('PUT', viewer, privatePostId);
    expect(privateRead.statusCode).toBe(403);
    expect(privateWrite.statusCode).toBe(403);
    expect(privateRead.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_PRIVATE' },
    });

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/reaction_private_author/follow',
      headers: auth(viewer.accessToken),
    });
    await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/reaction_private_viewer/approve',
      headers: auth(privateAuthor.accessToken),
    });
    const allowed = await requestReaction('PUT', viewer, privatePostId);
    expect(allowed.statusCode).toBe(200);
    expect(readReaction(allowed).reactionCount).toBe(1);

    const authorBlock = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/reaction_private_viewer/block',
      headers: auth(privateAuthor.accessToken),
    });
    expect(authorBlock.statusCode).toBe(200);
    const blockedRead = await requestReaction('GET', viewer, privatePostId);
    expect(blockedRead.statusCode).toBe(403);
    expect(blockedRead.json()).toMatchObject({
      error: { code: 'SOCIAL_RELATION_BLOCKED' },
    });
    const privateAuthorState = await requestReaction(
      'GET',
      privateAuthor,
      privatePostId,
    );
    expect(readReaction(privateAuthorState).reactionCount).toBe(0);

    const publicAuthor = await createUser('reaction_public_author');
    const blocker = await createUser('reaction_public_blocker');
    const publicPostId = await createPost(publicAuthor);
    expect(
      (await requestReaction('PUT', blocker, publicPostId)).statusCode,
    ).toBe(200);
    const viewerBlock = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/reaction_public_author/block',
      headers: auth(blocker.accessToken),
    });
    expect(viewerBlock.statusCode).toBe(200);
    const publicAuthorState = await requestReaction(
      'GET',
      publicAuthor,
      publicPostId,
    );
    expect(readReaction(publicAuthorState).reactionCount).toBe(0);
  });

  it('fails closed for missing and soft-deleted posts', async () => {
    const author = await createUser('reaction_deleted_author');
    const viewer = await createUser('reaction_deleted_viewer');
    const postId = await createPost(author);
    const missingPostId = randomUUID();

    for (const method of ['GET', 'PUT', 'DELETE'] as const) {
      const missing = await requestReaction(method, viewer, missingPostId);
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({
        error: { code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' },
      });
    }

    expect((await requestReaction('PUT', viewer, postId)).statusCode).toBe(200);
    const deleted = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}`,
      headers: auth(author.accessToken),
    });
    expect(deleted.statusCode).toBe(200);

    for (const method of ['GET', 'PUT', 'DELETE'] as const) {
      const unavailable = await requestReaction(method, viewer, postId);
      expect(unavailable.statusCode).toBe(404);
      expect(unavailable.json()).toMatchObject({
        error: { code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' },
      });
    }
  });
});
