import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-comment-access-secret-00000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-comment-refresh-secret-0000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_comments_test';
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

type CommentDto = {
  schemaVersion: 1;
  id: string;
  author: { username: string };
  body: string;
  createdAt: string;
};

type CommentPage = {
  schemaVersion: 1;
  items: CommentDto[];
  nextCursor: string | null;
};

runTests('social workout comments', () => {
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
      `truncate social_workout_comments, social_workout_reactions,
       social_workout_posts, social_blocks, social_follow_requests,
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
      [author.user.id, `comment-post-${randomUUID()}`],
    );
    const postId = rows[0]?.id;
    if (!postId) throw new Error('Failed to create social workout post');
    return postId;
  };

  const createComment = (
    user: UserSession,
    postId: string,
    body: string,
    idempotencyKey = `comment-key-${randomUUID()}`,
  ) =>
    app().inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: auth(user.accessToken),
      payload: { body, idempotencyKey },
    });

  const listComments = (user: UserSession, postId: string, query = '') =>
    app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}/comments${query}`,
      headers: auth(user.accessToken),
    });

  it('requires authentication and a social profile for writes, with safe idempotency', async () => {
    const author = await createUser('comment_auth_author');
    const viewer = await createUser('comment_auth_viewer');
    const noProfile = await createUser('comment_auth_no_profile', {
      createProfile: false,
    });
    const postId = await createPost(author);

    const unauthenticated = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}/comments`,
    });
    expect(unauthenticated.statusCode).toBe(401);

    const missingProfile = await createComment(noProfile, postId, 'Hello');
    expect(missingProfile.statusCode).toBe(409);
    expect(missingProfile.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_REQUIRED' },
    });

    const key = `comment-idempotency-${randomUUID()}`;
    const first = await createComment(
      viewer,
      postId,
      '  Strong session  ',
      key,
    );
    const replay = await createComment(viewer, postId, 'Strong session', key);
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());

    const reused = await createComment(viewer, postId, 'Different text', key);
    expect(reused.statusCode).toBe(409);
    expect(reused.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE' },
    });

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_workout_comments;',
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it('lists comments oldest first with opaque cursor pagination', async () => {
    const author = await createUser('comment_page_author');
    const commenter = await createUser('comment_page_writer');
    const postId = await createPost(author);
    const ids: string[] = [];

    for (const body of ['First', 'Second', 'Third']) {
      const response = await createComment(commenter, postId, body);
      expect(response.statusCode).toBe(200);
      ids.push((response.json() as { comment: CommentDto }).comment.id);
    }
    for (const [index, id] of ids.entries()) {
      await pool!.query(
        `update social_workout_comments
         set created_at = $1::timestamptz where id = $2;`,
        [`2026-07-31T12:0${index}:00.000Z`, id],
      );
    }

    const firstPageResponse = await listComments(author, postId, '?limit=2');
    expect(firstPageResponse.statusCode).toBe(200);
    const firstPage = firstPageResponse.json() as CommentPage;
    expect(firstPage.schemaVersion).toBe(1);
    expect(firstPage.items.map((item) => item.body)).toEqual([
      'First',
      'Second',
    ]);
    expect(firstPage.nextCursor).toEqual(expect.any(String));

    const secondPageResponse = await listComments(
      author,
      postId,
      `?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor!)}`,
    );
    const secondPage = secondPageResponse.json() as CommentPage;
    expect(secondPage.items.map((item) => item.body)).toEqual(['Third']);
    expect(secondPage.nextCursor).toBeNull();

    const invalidCursor = await listComments(author, postId, '?cursor=invalid');
    expect(invalidCursor.statusCode).toBe(400);
    expect(invalidCursor.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_COMMENT_INVALID_CURSOR' },
    });
  });

  it('allows the comment author or post owner to delete and hides other attempts', async () => {
    const author = await createUser('comment_delete_author');
    const commenter = await createUser('comment_delete_writer');
    const stranger = await createUser('comment_delete_stranger');
    const postId = await createPost(author);

    const first = await createComment(commenter, postId, 'Owner can moderate');
    const firstId = (first.json() as { comment: CommentDto }).comment.id;
    const denied = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}/comments/${firstId}`,
      headers: auth(stranger.accessToken),
    });
    expect(denied.statusCode).toBe(404);

    const moderated = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}/comments/${firstId}`,
      headers: auth(author.accessToken),
    });
    expect(moderated.statusCode).toBe(200);

    const second = await createComment(commenter, postId, 'Self delete');
    const secondId = (second.json() as { comment: CommentDto }).comment.id;
    const selfDeleted = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}/comments/${secondId}`,
      headers: auth(commenter.accessToken),
    });
    expect(selfDeleted.statusCode).toBe(200);
    expect((await listComments(author, postId)).json()).toMatchObject({
      items: [],
    });
  });

  it('enforces post access, commenter privacy, and block cleanup', async () => {
    const privateAuthor = await createUser('comment_private_post_author', {
      visibility: 'private',
    });
    const viewer = await createUser('comment_private_post_viewer');
    const privatePostId = await createPost(privateAuthor);
    expect((await listComments(viewer, privatePostId)).statusCode).toBe(403);
    expect(
      (await createComment(viewer, privatePostId, 'Not allowed')).statusCode,
    ).toBe(403);

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/comment_private_post_author/follow',
      headers: auth(viewer.accessToken),
    });
    await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/comment_private_post_viewer/approve',
      headers: auth(privateAuthor.accessToken),
    });
    expect(
      (await createComment(viewer, privatePostId, 'Now allowed')).statusCode,
    ).toBe(200);

    const publicAuthor = await createUser('comment_visibility_author');
    const privateCommenter = await createUser('comment_visibility_private', {
      visibility: 'private',
    });
    const observer = await createUser('comment_visibility_observer');
    const publicPostId = await createPost(publicAuthor);
    await createComment(
      privateCommenter,
      publicPostId,
      'Private author comment',
    );
    expect((await listComments(observer, publicPostId)).json()).toMatchObject({
      items: [],
    });

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/comment_visibility_private/follow',
      headers: auth(observer.accessToken),
    });
    await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/comment_visibility_observer/approve',
      headers: auth(privateCommenter.accessToken),
    });
    expect(
      ((await listComments(observer, publicPostId)).json() as CommentPage)
        .items,
    ).toHaveLength(1);

    const blocked = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/comment_visibility_private/block',
      headers: auth(publicAuthor.accessToken),
    });
    expect(blocked.statusCode).toBe(200);
    expect(
      (await listComments(publicAuthor, publicPostId)).json(),
    ).toMatchObject({
      items: [],
    });
    const { rows } = await pool!.query<{ count: string }>(
      `select count(*)::text as count from social_workout_comments
       where post_id = $1;`,
      [publicPostId],
    );
    expect(Number(rows[0]?.count)).toBe(0);
  });
});
