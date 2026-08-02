import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-rate-limit-access-secret-00000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-rate-limit-refresh-secret-0000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_rate_limits_test';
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

runTests('social write rate limits', () => {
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
      `truncate social_write_rate_limits, social_notifications,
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

  const createUser = async (username: string): Promise<UserSession> => {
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
      payload: { username, displayName: username, visibility: 'public' },
    });
    expect(profile.statusCode).toBe(200);
    return session;
  };

  const currentWindow = (windowSeconds: number): Date => {
    const windowMs = windowSeconds * 1000;
    return new Date(Math.floor(Date.now() / windowMs) * windowMs);
  };

  const setUsage = async (
    userId: string,
    policyKey: string,
    windowSeconds: number,
    requestCount: number,
    windowStartedAt = currentWindow(windowSeconds),
  ) => {
    await pool!.query(
      `insert into social_write_rate_limits
       (user_id, policy_key, window_seconds, window_started_at, request_count)
       values ($1, $2, $3, $4, $5)
       on conflict (user_id, policy_key) do update set
         window_seconds = excluded.window_seconds,
         window_started_at = excluded.window_started_at,
         request_count = excluded.request_count;`,
      [userId, policyKey, windowSeconds, windowStartedAt, requestCount],
    );
  };

  const expectLimited = (
    response: Awaited<ReturnType<ReturnType<typeof app>['inject']>>,
  ) => {
    expect(response.statusCode).toBe(429);
    expect(response.headers['retry-after']).toMatch(/^\d+$/);
    expect(response.json()).toMatchObject({
      error: {
        code: 'SOCIAL_RATE_LIMITED',
        details: { retryAfterSeconds: expect.any(Number) },
      },
    });
  };

  it('returns a bounded 429 and resets the same compact row after expiry', async () => {
    const user = await createUser('rate_profile');
    await setUsage(user.user.id, 'profile_update_hour', 3600, 30);

    const limited = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(user.accessToken),
      payload: {
        username: 'rate_profile',
        displayName: 'Blocked update',
        visibility: 'public',
      },
    });
    expectLimited(limited);

    await setUsage(
      user.user.id,
      'profile_update_hour',
      3600,
      30,
      new Date(Date.now() - 2 * 3600 * 1000),
    );
    const allowed = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(user.accessToken),
      payload: {
        username: 'rate_profile',
        displayName: 'Allowed update',
        visibility: 'public',
      },
    });
    expect(allowed.statusCode).toBe(200);

    const { rows } = await pool!.query<{ count: number; rows: string }>(
      `select max(request_count)::int as count, count(*)::text as rows
       from social_write_rate_limits
       where user_id = $1 and policy_key = 'profile_update_hour';`,
      [user.user.id],
    );
    expect(rows[0]).toEqual({ count: 1, rows: '1' });
  });

  it('blocks event-producing writes before they create side effects', async () => {
    const user = await createUser('rate_actor');
    await setUsage(user.user.id, 'follow_create_10m', 600, 30);
    await setUsage(user.user.id, 'workout_post_create_hour', 3600, 10);
    await setUsage(user.user.id, 'reaction_toggle_10m', 600, 120);
    await setUsage(user.user.id, 'comment_create_10m', 600, 20);
    const postId = randomUUID();

    expectLimited(
      await app().inject({
        method: 'POST',
        url: '/v1/social/profiles/any_target/follow',
        headers: auth(user.accessToken),
      }),
    );
    expectLimited(
      await app().inject({
        method: 'POST',
        url: '/v1/social/workout-posts',
        headers: auth(user.accessToken),
        payload: {},
      }),
    );
    expectLimited(
      await app().inject({
        method: 'PUT',
        url: `/v1/social/workout-posts/${postId}/reaction`,
        headers: auth(user.accessToken),
      }),
    );
    expectLimited(
      await app().inject({
        method: 'DELETE',
        url: `/v1/social/workout-posts/${postId}/reaction`,
        headers: auth(user.accessToken),
      }),
    );
    expectLimited(
      await app().inject({
        method: 'POST',
        url: `/v1/social/workout-posts/${postId}/comments`,
        headers: auth(user.accessToken),
        payload: {},
      }),
    );

    const { rows } = await pool!.query<{ count: string }>(
      `select (
        (select count(*) from social_follows) +
        (select count(*) from social_follow_requests) +
        (select count(*) from social_workout_posts) +
        (select count(*) from social_workout_reactions) +
        (select count(*) from social_workout_comments) +
        (select count(*) from social_notifications)
      )::text as count;`,
    );
    expect(rows[0]?.count).toBe('0');
  });

  it('enforces the daily cap atomically without consuming the short window', async () => {
    const user = await createUser('rate_daily');
    await setUsage(user.user.id, 'follow_create_day', 86400, 200);

    const response = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/any_target/follow',
      headers: auth(user.accessToken),
    });
    expectLimited(response);

    const { rows } = await pool!.query<{
      dailyCount: number;
      shortRows: string;
    }>(
      `select
         max(request_count) filter (where policy_key = 'follow_create_day')::int as "dailyCount",
         count(*) filter (where policy_key = 'follow_create_10m')::text as "shortRows"
       from social_write_rate_limits
       where user_id = $1;`,
      [user.user.id],
    );
    expect(rows[0]).toEqual({ dailyCount: 200, shortRows: '0' });
  });

  it('does not consume a user quota before authentication succeeds', async () => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/any_target/follow',
    });
    expect(response.statusCode).toBe(401);
    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_write_rate_limits;',
    );
    expect(rows[0]?.count).toBe('0');
  });
});
