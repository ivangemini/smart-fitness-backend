import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-reports-access-secret-0000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-reports-refresh-secret-000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_reports_test';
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

type ReportRow = {
  target_type: string;
  target_user_id: string;
  post_id: string | null;
  comment_id: string | null;
  reason: string;
};

runTests('social reports', () => {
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
      `truncate social_reports, social_write_rate_limits, social_notifications,
       social_workout_comments, social_workout_reactions,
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
    visibility: 'public' | 'private' = 'public',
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

  const createPost = async (userId: string): Promise<string> => {
    const sessionId = randomUUID();
    await pool!.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status, revision)
       values ($1, $2, now() - interval '30 minutes', now(), 30, 'completed', 1);`,
      [sessionId, userId],
    );
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_posts
       (user_id, source_workout_session_id, source_workout_revision,
        snapshot_version, snapshot, caption, idempotency_key)
       values ($1, $2, 1, 1, '{"schemaVersion":1,"title":"Reportable"}'::jsonb,
        'Reportable workout', $3)
       returning id;`,
      [userId, sessionId, `post-${randomUUID()}`],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Post was not created');
    return id;
  };

  const createComment = async (
    postId: string,
    userId: string,
  ): Promise<string> => {
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_comments
       (post_id, user_id, body, idempotency_key)
       values ($1, $2, 'Reportable comment', $3)
       returning id;`,
      [postId, userId, `comment-${randomUUID()}`],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Comment was not created');
    return id;
  };

  const report = (token: string, url: string, reason = 'spam') =>
    app().inject({
      method: 'POST',
      url,
      headers: auth(token),
      payload: { reason },
    });

  const expectReceipt = (
    response: Awaited<ReturnType<ReturnType<typeof app>['inject']>>,
  ) => {
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      report: { schemaVersion: 1, received: true },
    });
  };

  it('creates bounded profile, post, and comment reports idempotently', async () => {
    const reporter = await createUser('reporter');
    const postAuthor = await createUser('post_author');
    const commenter = await createUser('commenter');
    const postId = await createPost(postAuthor.user.id);
    const commentId = await createComment(postId, commenter.user.id);

    expectReceipt(
      await report(
        reporter.accessToken,
        '/v1/social/reports/profiles/post_author',
        'impersonation',
      ),
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${postId}`,
        'spam',
      ),
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${postId}/comments/${commentId}`,
        'harassment',
      ),
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        '/v1/social/reports/profiles/post_author',
        'other',
      ),
    );

    const { rows } = await pool!.query<ReportRow>(
      `select target_type, target_user_id, post_id, comment_id, reason
       from social_reports
       where reporter_user_id = $1
       order by target_type;`,
      [reporter.user.id],
    );
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target_type: 'profile',
          target_user_id: postAuthor.user.id,
          post_id: null,
          comment_id: null,
          reason: 'impersonation',
        }),
        expect.objectContaining({
          target_type: 'workout_post',
          target_user_id: postAuthor.user.id,
          post_id: postId,
          comment_id: null,
          reason: 'spam',
        }),
        expect.objectContaining({
          target_type: 'workout_comment',
          target_user_id: commenter.user.id,
          post_id: postId,
          comment_id: commentId,
          reason: 'harassment',
        }),
      ]),
    );
  });

  it('rejects self-reporting, invalid reasons, and missing targets', async () => {
    const user = await createUser('self_report');
    const postId = await createPost(user.user.id);

    const selfProfile = await report(
      user.accessToken,
      '/v1/social/reports/profiles/self_report',
    );
    expect(selfProfile.statusCode).toBe(400);
    expect(selfProfile.json()).toMatchObject({
      error: { code: 'SOCIAL_REPORT_SELF_NOT_ALLOWED' },
    });

    const selfPost = await report(
      user.accessToken,
      `/v1/social/reports/workout-posts/${postId}`,
    );
    expect(selfPost.statusCode).toBe(400);

    const invalidReason = await report(
      user.accessToken,
      `/v1/social/reports/workout-posts/${randomUUID()}`,
      'free-form-reason',
    );
    expect(invalidReason.statusCode).toBe(400);

    const missing = await report(
      user.accessToken,
      `/v1/social/reports/workout-posts/${randomUUID()}`,
    );
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({
      error: { code: 'SOCIAL_REPORT_TARGET_NOT_FOUND' },
    });
  });

  it('fails closed for private and blocked targets', async () => {
    const reporter = await createUser('visibility_reporter');
    const privateAuthor = await createUser('private_author', 'private');
    const privateCommenter = await createUser('private_commenter', 'private');
    const publicAuthor = await createUser('public_author');
    const privatePostId = await createPost(privateAuthor.user.id);
    const publicPostId = await createPost(publicAuthor.user.id);
    const commentId = await createComment(
      publicPostId,
      privateCommenter.user.id,
    );

    const privatePost = await report(
      reporter.accessToken,
      `/v1/social/reports/workout-posts/${privatePostId}`,
    );
    expect(privatePost.statusCode).toBe(404);

    const privateComment = await report(
      reporter.accessToken,
      `/v1/social/reports/workout-posts/${publicPostId}/comments/${commentId}`,
    );
    expect(privateComment.statusCode).toBe(404);

    await pool!.query(
      `insert into social_follows (follower_user_id, followed_user_id)
       values ($1, $2), ($1, $3);`,
      [reporter.user.id, privateAuthor.user.id, privateCommenter.user.id],
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${privatePostId}`,
      ),
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${publicPostId}/comments/${commentId}`,
      ),
    );

    const blockedAuthor = await createUser('blocked_author');
    await pool!.query(
      `insert into social_blocks (blocker_user_id, blocked_user_id)
       values ($1, $2);`,
      [blockedAuthor.user.id, reporter.user.id],
    );
    const blocked = await report(
      reporter.accessToken,
      '/v1/social/reports/profiles/blocked_author',
    );
    expect(blocked.statusCode).toBe(404);
  });

  it('rate limits report creation without creating a report', async () => {
    const reporter = await createUser('limited_reporter');
    await createUser('limited_target');
    const windowStartedAt = new Date(
      Math.floor(Date.now() / 600_000) * 600_000,
    );
    await pool!.query(
      `insert into social_write_rate_limits
       (user_id, policy_key, window_seconds, window_started_at, request_count)
       values ($1, 'report_create_10m', 600, $2, 10);`,
      [reporter.user.id, windowStartedAt],
    );

    const limited = await report(
      reporter.accessToken,
      '/v1/social/reports/profiles/limited_target',
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toMatch(/^\d+$/);
    expect(limited.json()).toMatchObject({
      error: {
        code: 'SOCIAL_RATE_LIMITED',
        details: { retryAfterSeconds: expect.any(Number) },
      },
    });
    const count = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_reports;',
    );
    expect(Number(count.rows[0]?.count)).toBe(0);
  });

  it('retains report evidence after the reported content is deleted', async () => {
    const reporter = await createUser('retention_reporter');
    const author = await createUser('retention_author');
    const commenter = await createUser('retention_commenter');
    const postId = await createPost(author.user.id);
    const commentId = await createComment(postId, commenter.user.id);

    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${postId}`,
      ),
    );
    expectReceipt(
      await report(
        reporter.accessToken,
        `/v1/social/reports/workout-posts/${postId}/comments/${commentId}`,
      ),
    );

    await pool!.query('delete from social_workout_posts where id = $1;', [
      postId,
    ]);
    const { rows } = await pool!.query<{ count: string }>(
      `select count(*)::text as count
       from social_reports
       where reporter_user_id = $1;`,
      [reporter.user.id],
    );
    expect(Number(rows[0]?.count)).toBe(2);
  });

  it('enforces target shape, self-report, reason, and dedupe constraints', async () => {
    const reporter = await createUser('constraint_reporter');
    const target = await createUser('constraint_target');

    await pool!.query(
      `insert into social_reports
       (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
       values ($1, 'profile', $2, 'spam', 'profile:constraint');`,
      [reporter.user.id, target.user.id],
    );
    await expect(
      pool!.query(
        `insert into social_reports
         (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
         values ($1, 'profile', $2, 'other', 'profile:constraint');`,
        [reporter.user.id, target.user.id],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool!.query(
        `insert into social_reports
         (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
         values ($1, 'profile', $1, 'spam', 'self');`,
        [reporter.user.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool!.query(
        `insert into social_reports
         (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
         values ($1, 'workout_post', $2, 'spam', 'missing-post-shape');`,
        [reporter.user.id, target.user.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool!.query(
        `insert into social_reports
         (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
         values ($1, 'profile', $2, 'custom', 'invalid-reason');`,
        [reporter.user.id, target.user.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
