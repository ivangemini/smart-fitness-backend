import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-notification-access-secret-000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-notification-refresh-secret-00000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_notifications_test';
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

type NotificationDto = {
  schemaVersion: 1;
  id: string;
  type:
    | 'follow_request'
    | 'follow_accepted'
    | 'workout_reaction'
    | 'workout_comment';
  actor: {
    schemaVersion: 1;
    username: string;
    displayName: string;
    bio: string | null;
    avatarUrl: string | null;
    visibility: 'public' | 'private';
    createdAt: string;
    updatedAt: string;
  };
  postId: string | null;
  commentId: string | null;
  readAt: string | null;
  createdAt: string;
};

type NotificationPage = {
  schemaVersion: 1;
  items: NotificationDto[];
  nextCursor: string | null;
};

runTests('social notifications', () => {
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
      `truncate social_notifications, social_workout_comments,
       social_workout_reactions, social_workout_posts, social_blocks,
       social_follow_requests, social_follows, social_profiles,
       sessions, devices, users restart identity cascade;`,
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

  const listNotifications = (user: UserSession, query = '') =>
    app().inject({
      method: 'GET',
      url: `/v1/social/notifications${query}`,
      headers: auth(user.accessToken),
    });

  const follow = (actor: UserSession, username: string) =>
    app().inject({
      method: 'POST',
      url: `/v1/social/profiles/${username}/follow`,
      headers: auth(actor.accessToken),
    });

  const createPost = async (author: UserSession): Promise<string> => {
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_posts
       (user_id, source_workout_revision, snapshot_version, snapshot,
        caption, idempotency_key)
       values ($1, 1, 1, '{"schemaVersion":1,"title":"Public workout"}'::jsonb,
        'Public caption', $2)
       returning id;`,
      [author.user.id, `notification-post-${randomUUID()}`],
    );
    const postId = rows[0]?.id;
    if (!postId) throw new Error('Failed to create social workout post');
    return postId;
  };

  it('requires authentication but not an existing Social profile for reads', async () => {
    const noProfile = await createUser('notify_no_profile', {
      createProfile: false,
    });
    const unauthenticated = await app().inject({
      method: 'GET',
      url: '/v1/social/notifications',
    });
    expect(unauthenticated.statusCode).toBe(401);

    const response = await listNotifications(noProfile);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      schemaVersion: 1,
      items: [],
      nextCursor: null,
    });
  });

  it('creates and removes private follow-request notifications idempotently', async () => {
    const requester = await createUser('notify_requester');
    const target = await createUser('notify_private_target', {
      visibility: 'private',
    });

    expect((await follow(requester, 'notify_private_target')).statusCode).toBe(
      200,
    );
    expect((await follow(requester, 'notify_private_target')).statusCode).toBe(
      200,
    );

    const page = (await listNotifications(target)).json() as NotificationPage;
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      schemaVersion: 1,
      type: 'follow_request',
      actor: { username: 'notify_requester' },
      postId: null,
      commentId: null,
      readAt: null,
    });
    expect(page.items[0]).not.toHaveProperty('email');
    expect(page.items[0]?.actor).not.toHaveProperty('email');

    const cancel = await app().inject({
      method: 'DELETE',
      url: '/v1/social/profiles/notify_private_target/follow',
      headers: auth(requester.accessToken),
    });
    expect(cancel.statusCode).toBe(200);
    expect((await listNotifications(target)).json()).toMatchObject({
      items: [],
    });
  });

  it('removes the request event and creates an accepted-follow notification', async () => {
    const requester = await createUser('notify_accepted_requester');
    const target = await createUser('notify_accepted_target', {
      visibility: 'private',
    });
    await follow(requester, 'notify_accepted_target');

    const approve = await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/notify_accepted_requester/approve',
      headers: auth(target.accessToken),
    });
    expect(approve.statusCode).toBe(200);
    expect((await listNotifications(target)).json()).toMatchObject({
      items: [],
    });

    const requesterPage = (
      await listNotifications(requester)
    ).json() as NotificationPage;
    expect(requesterPage.items).toHaveLength(1);
    expect(requesterPage.items[0]).toMatchObject({
      type: 'follow_accepted',
      actor: { username: 'notify_accepted_target' },
      postId: null,
      commentId: null,
    });
  });

  it('creates and removes a single workout-reaction notification', async () => {
    const author = await createUser('notify_reaction_author');
    const reactor = await createUser('notify_reaction_actor');
    const postId = await createPost(author);

    for (let index = 0; index < 2; index += 1) {
      const response = await app().inject({
        method: 'PUT',
        url: `/v1/social/workout-posts/${postId}/reaction`,
        headers: auth(reactor.accessToken),
      });
      expect(response.statusCode).toBe(200);
    }

    const page = (await listNotifications(author)).json() as NotificationPage;
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      type: 'workout_reaction',
      actor: { username: 'notify_reaction_actor' },
      postId,
      commentId: null,
    });

    const removed = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}/reaction`,
      headers: auth(reactor.accessToken),
    });
    expect(removed.statusCode).toBe(200);
    expect((await listNotifications(author)).json()).toMatchObject({
      items: [],
    });

    await app().inject({
      method: 'PUT',
      url: `/v1/social/workout-posts/${postId}/reaction`,
      headers: auth(author.accessToken),
    });
    expect((await listNotifications(author)).json()).toMatchObject({
      items: [],
    });
  });

  it('creates one comment notification and cascades it when the comment is deleted', async () => {
    const author = await createUser('notify_comment_author');
    const commenter = await createUser('notify_comment_actor');
    const postId = await createPost(author);
    const idempotencyKey = `notification-comment-${randomUUID()}`;

    const first = await app().inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: auth(commenter.accessToken),
      payload: { body: 'Strong session', idempotencyKey },
    });
    expect(first.statusCode).toBe(200);
    const commentId = (first.json() as { comment: { id: string } }).comment.id;

    const replay = await app().inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: auth(commenter.accessToken),
      payload: { body: 'Strong session', idempotencyKey },
    });
    expect(replay.statusCode).toBe(200);

    const page = (await listNotifications(author)).json() as NotificationPage;
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      type: 'workout_comment',
      actor: { username: 'notify_comment_actor' },
      postId,
      commentId,
    });

    const deleted = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}/comments/${commentId}`,
      headers: auth(commenter.accessToken),
    });
    expect(deleted.statusCode).toBe(200);
    expect((await listNotifications(author)).json()).toMatchObject({
      items: [],
    });

    const self = await app().inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: auth(author.accessToken),
      payload: {
        body: 'Owner note',
        idempotencyKey: `owner-comment-${randomUUID()}`,
      },
    });
    expect(self.statusCode).toBe(200);
    expect((await listNotifications(author)).json()).toMatchObject({
      items: [],
    });
  });

  it('lists newest first with opaque pagination and rejects invalid cursors', async () => {
    const owner = await createUser('notify_page_owner');
    const firstActor = await createUser('notify_page_first');
    const secondActor = await createUser('notify_page_second');
    const thirdActor = await createUser('notify_page_third');
    const postId = await createPost(owner);

    for (const actor of [firstActor, secondActor, thirdActor]) {
      await app().inject({
        method: 'PUT',
        url: `/v1/social/workout-posts/${postId}/reaction`,
        headers: auth(actor.accessToken),
      });
    }
    const { rows } = await pool!.query<{ id: string }>(
      `select id from social_notifications
       where user_id = $1 order by created_at asc, id asc;`,
      [owner.user.id],
    );
    for (const [index, row] of rows.entries()) {
      await pool!.query(
        `update social_notifications set created_at = $1::timestamptz where id = $2;`,
        [`2026-07-31T12:0${index}:00.000Z`, row.id],
      );
    }

    const firstPageResponse = await listNotifications(owner, '?limit=2');
    expect(firstPageResponse.statusCode).toBe(200);
    const firstPage = firstPageResponse.json() as NotificationPage;
    expect(firstPage.items.map((item) => item.actor.username)).toEqual([
      'notify_page_third',
      'notify_page_second',
    ]);
    expect(firstPage.nextCursor).toEqual(expect.any(String));

    const secondPageResponse = await listNotifications(
      owner,
      `?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor!)}`,
    );
    const secondPage = secondPageResponse.json() as NotificationPage;
    expect(secondPage.items.map((item) => item.actor.username)).toEqual([
      'notify_page_first',
    ]);
    expect(secondPage.nextCursor).toBeNull();

    const invalid = await listNotifications(owner, '?cursor=invalid');
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({
      error: { code: 'SOCIAL_NOTIFICATION_INVALID_CURSOR' },
    });
  });

  it('marks only owned notifications read and keeps the operation idempotent', async () => {
    const requester = await createUser('notify_read_requester');
    const target = await createUser('notify_read_target', {
      visibility: 'private',
    });
    const stranger = await createUser('notify_read_stranger');
    await follow(requester, 'notify_read_target');
    const page = (await listNotifications(target)).json() as NotificationPage;
    const notificationId = page.items[0]!.id;

    const denied = await app().inject({
      method: 'PUT',
      url: `/v1/social/notifications/${notificationId}/read`,
      headers: auth(stranger.accessToken),
    });
    expect(denied.statusCode).toBe(404);

    const first = await app().inject({
      method: 'PUT',
      url: `/v1/social/notifications/${notificationId}/read`,
      headers: auth(target.accessToken),
    });
    expect(first.statusCode).toBe(200);
    const firstNotification = (
      first.json() as { notification: NotificationDto }
    ).notification;
    expect(firstNotification.readAt).toEqual(expect.any(String));

    const replay = await app().inject({
      method: 'PUT',
      url: `/v1/social/notifications/${notificationId}/read`,
      headers: auth(target.accessToken),
    });
    const replayNotification = (
      replay.json() as { notification: NotificationDto }
    ).notification;
    expect(replay.statusCode).toBe(200);
    expect(replayNotification.readAt).toBe(firstNotification.readAt);
  });

  it('clears notifications between users when either side blocks', async () => {
    const requester = await createUser('notify_block_requester');
    const target = await createUser('notify_block_target', {
      visibility: 'private',
    });
    await follow(requester, 'notify_block_target');
    expect(
      ((await listNotifications(target)).json() as NotificationPage).items,
    ).toHaveLength(1);

    const blocked = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/notify_block_requester/block',
      headers: auth(target.accessToken),
    });
    expect(blocked.statusCode).toBe(200);
    expect((await listNotifications(target)).json()).toMatchObject({
      items: [],
    });
    expect((await listNotifications(requester)).json()).toMatchObject({
      items: [],
    });

    const { rows } = await pool!.query<{ count: string }>(
      `select count(*)::text as count from social_notifications
       where (user_id = $1 and actor_user_id = $2)
          or (user_id = $2 and actor_user_id = $1);`,
      [target.user.id, requester.user.id],
    );
    expect(Number(rows[0]?.count)).toBe(0);
  });
});
