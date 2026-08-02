import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-post-access-secret-00000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-post-refresh-secret-000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_posts_test';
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

type PostDto = {
  schemaVersion: 2;
  id: string;
  author: { username: string; displayName: string };
  caption: string | null;
  workout: Record<string, unknown>;
  image: unknown | null;
  createdAt: string;
};

runTests('social workout posts', () => {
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
       social_follows, social_profiles, workout_sets, workout_session_exercises,
       workout_sessions, sessions, devices, users restart identity cascade;`,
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

  const createWorkout = async (
    userId: string,
    input: { status?: string; title?: string } = {},
  ): Promise<string> => {
    const sessionId = randomUUID();
    const exerciseId = randomUUID();
    await pool!.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status, notes,
        session_data, revision, updated_by)
       values ($1, $2, now() - interval '45 minutes', now(), 45, $3,
        'private session note', $4::jsonb, 3, $2);`,
      [
        sessionId,
        userId,
        input.status ?? 'completed',
        JSON.stringify({
          workoutTitle: input.title ?? 'Upper body',
          privateNote: 'never publish me',
        }),
      ],
    );
    await pool!.query(
      `insert into workout_session_exercises
       (id, user_id, workout_session_id, exercise_id, exercise_name, exercise_order)
       values ($1, $2, $3, 'bench-press', 'Bench Press', 0);`,
      [exerciseId, userId, sessionId],
    );
    await pool!.query(
      `insert into workout_sets
       (id, user_id, workout_session_id, workout_session_exercise_id,
        exercise_id, exercise_name, set_order, weight, reps, completed, actual_rpe)
       values
       ($1, $2, $3, $4, 'bench-press', 'Bench Press', 0, 80, 8, true, 8.5),
       ($5, $2, $3, $4, 'bench-press', 'Bench Press', 1, 70, 10, true, 9);`,
      [randomUUID(), userId, sessionId, exerciseId, randomUUID()],
    );
    return sessionId;
  };

  const createPost = async (
    user: UserSession,
    sourceWorkoutSessionId: string,
    overrides: Record<string, unknown> = {},
  ) =>
    app().inject({
      method: 'POST',
      url: '/v1/social/workout-posts',
      headers: auth(user.accessToken),
      payload: {
        sourceWorkoutSessionId,
        caption: 'Solid session',
        idempotencyKey: `post-${randomUUID()}`,
        share: {
          title: true,
          duration: true,
          exercises: true,
          sets: true,
          load: false,
          repetitions: true,
          rpe: false,
          volume: true,
        },
        ...overrides,
      },
    });

  it('requires authentication and an owned completed workout', async () => {
    const alice = await createUser('alice_owner');
    const bob = await createUser('bob_owner');
    const source = await createWorkout(alice.user.id);

    const unauthenticated = await app().inject({
      method: 'POST',
      url: '/v1/social/workout-posts',
      payload: {},
    });
    expect(unauthenticated.statusCode).toBe(401);

    const wrongOwner = await createPost(bob, source);
    expect(wrongOwner.statusCode).toBe(404);
    expect(wrongOwner.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_SOURCE_NOT_FOUND' },
    });

    const draft = await createWorkout(alice.user.id, { status: 'active' });
    const incomplete = await createPost(alice, draft);
    expect(incomplete.statusCode).toBe(400);
    expect(incomplete.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_SOURCE_NOT_COMPLETED' },
    });
  });

  it('creates an idempotent bounded snapshot with field-level redaction', async () => {
    const alice = await createUser('alice_snapshot');
    const source = await createWorkout(alice.user.id);
    const idempotencyKey = `post-${randomUUID()}`;

    const first = await createPost(alice, source, { idempotencyKey });
    const second = await createPost(alice, source, { idempotencyKey });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    const post = (first.json() as { post: PostDto }).post;
    expect((second.json() as { post: PostDto }).post.id).toBe(post.id);
    expect(post.workout).toEqual({
      schemaVersion: 1,
      title: 'Upper body',
      durationMinutes: 45,
      exercises: [
        {
          name: 'Bench Press',
          sets: [{ reps: 8 }, { reps: 10 }],
        },
      ],
      totalVolume: 1340,
    });
    const serialized = JSON.stringify(first.json());
    expect(serialized).not.toContain('private session note');
    expect(serialized).not.toContain('never publish me');
    expect(serialized).not.toContain(source);
    expect(serialized).not.toContain(idempotencyKey);
    expect(serialized).not.toContain(alice.user.email);
    expect(serialized).not.toContain(alice.user.id);
    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_workout_posts;',
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it('keeps the published snapshot immutable after the private workout changes', async () => {
    const alice = await createUser('alice_immutable');
    const source = await createWorkout(alice.user.id, {
      title: 'Original title',
    });
    const created = await createPost(alice, source);
    const post = (created.json() as { post: PostDto }).post;

    await pool!.query(
      `update workout_sessions
       set session_data = '{"workoutTitle":"Changed title"}'::jsonb,
           duration_minutes = 5,
           revision = 9
       where id = $1;`,
      [source],
    );
    await pool!.query(
      'delete from workout_sets where workout_session_id = $1;',
      [source],
    );

    const loaded = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${post.id}`,
      headers: auth(alice.accessToken),
    });
    expect(loaded.statusCode).toBe(200);
    expect((loaded.json() as { post: PostDto }).post.workout).toEqual(
      post.workout,
    );
  });

  it('enforces private-profile follows and symmetric blocks', async () => {
    const alice = await createUser('alice_private_post', 'private');
    const bob = await createUser('bob_post_viewer');
    const source = await createWorkout(alice.user.id);
    const created = await createPost(alice, source);
    const post = (created.json() as { post: PostDto }).post;

    const privateRead = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${post.id}`,
      headers: auth(bob.accessToken),
    });
    expect(privateRead.statusCode).toBe(403);

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/alice_private_post/follow',
      headers: auth(bob.accessToken),
    });
    await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/bob_post_viewer/approve',
      headers: auth(alice.accessToken),
    });
    const allowed = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${post.id}`,
      headers: auth(bob.accessToken),
    });
    expect(allowed.statusCode).toBe(200);

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_post_viewer/block',
      headers: auth(alice.accessToken),
    });
    const blocked = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${post.id}`,
      headers: auth(bob.accessToken),
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({
      error: { code: 'SOCIAL_RELATION_BLOCKED' },
    });
  });

  it('lists with an opaque cursor and only the owner can delete', async () => {
    const alice = await createUser('alice_post_list');
    const bob = await createUser('bob_post_list');
    for (let index = 0; index < 3; index += 1) {
      const source = await createWorkout(alice.user.id, {
        title: `Workout ${index}`,
      });
      const response = await createPost(alice, source, {
        caption: `Post ${index}`,
      });
      expect(response.statusCode).toBe(200);
    }

    const firstPage = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/alice_post_list/workout-posts?limit=2',
      headers: auth(bob.accessToken),
    });
    expect(firstPage.statusCode).toBe(200);
    const firstBody = firstPage.json() as {
      items: PostDto[];
      nextCursor: string | null;
    };
    expect(firstBody.items).toHaveLength(2);
    expect(firstBody.nextCursor).toBeTruthy();

    const secondPage = await app().inject({
      method: 'GET',
      url: `/v1/social/profiles/alice_post_list/workout-posts?limit=2&cursor=${encodeURIComponent(firstBody.nextCursor!)}`,
      headers: auth(bob.accessToken),
    });
    expect(secondPage.statusCode).toBe(200);
    expect((secondPage.json() as { items: PostDto[] }).items).toHaveLength(1);

    const postId = firstBody.items[0]!.id;
    const forbiddenDelete = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}`,
      headers: auth(bob.accessToken),
    });
    expect(forbiddenDelete.statusCode).toBe(404);

    const ownerDelete = await app().inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}`,
      headers: auth(alice.accessToken),
    });
    expect(ownerDelete.statusCode).toBe(200);
    const deletedRead = await app().inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}`,
      headers: auth(alice.accessToken),
    });
    expect(deletedRead.statusCode).toBe(404);
  });
});
