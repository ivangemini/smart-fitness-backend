import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  completedModeration,
  FixtureModerationProvider,
  moderationSignal,
  SocialContentModerationFixture,
} from './helpers/social-content-moderation-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'moderation-access-secret-000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'moderation-refresh-secret-00000000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('Social proactive content moderation API', () => {
  const fixture = new SocialContentModerationFixture(databaseUrl!);

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  it('preserves existing Social behavior when enforcement is disabled', async () => {
    const provider = new FixtureModerationProvider(() =>
      completedModeration([
        moderationSignal('hate', 'high', 'high', [
          'hateful_or_dehumanizing_content',
        ]),
      ]),
    );
    const app = fixture.createApp(false, provider);
    const user = await fixture.register('disabled_gate');
    const workoutId = await fixture.createWorkout(user.user.id);

    const response = await fixture.createPost(app, user, workoutId, {
      caption: '  Solid   workout  ',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      post: { caption: 'Solid   workout' },
    });
    expect(provider.calls).toHaveLength(0);

    const capabilities = await app.inject({
      method: 'GET',
      url: '/v1/social/capabilities',
      headers: fixture.auth(user.accessToken),
    });
    expect(capabilities.statusCode).toBe(200);
    expect(capabilities.json()).toEqual({
      capabilities: {
        schemaVersion: 1,
        textModeration: {
          schemaVersion: 1,
          enforcementRequired: false,
          reviewRequiredBehavior: 'not_public',
        },
      },
    });
    expect(JSON.stringify(capabilities.json())).not.toContain('provider');
    expect(JSON.stringify(capabilities.json())).not.toContain('model');
  });

  it('fails closed with a typed unavailable error and no public post', async () => {
    const app = fixture.createApp(true);
    const user = await fixture.register('unavailable_gate');
    const workoutId = await fixture.createWorkout(user.user.id);

    const response = await fixture.createPost(app, user, workoutId, {
      caption: 'Normal training update',
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_CONTENT_MODERATION_UNAVAILABLE' },
    });

    const counts = await fixture.pool.query<{
      posts: string;
      runs: string;
    }>(`select
      (select count(*) from social_workout_posts)::text as posts,
      (select count(*) from social_content_moderation_runs)::text as runs;`);
    expect(counts.rows[0]).toEqual({ posts: '0', runs: '1' });
    expect(JSON.stringify(response.json())).not.toContain('private-fixture');
  });

  it.each([
    {
      name: 'allow',
      categories: [],
      status: 200,
      code: undefined,
      posts: '1',
    },
    {
      name: 'review',
      categories: [
        moderationSignal('harassment', 'medium', 'medium', [
          'targeted_harassment',
        ]),
      ],
      status: 409,
      code: 'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED',
      posts: '0',
    },
    {
      name: 'reject',
      categories: [
        moderationSignal('hate', 'high', 'high', [
          'hateful_or_dehumanizing_content',
        ]),
      ],
      status: 422,
      code: 'SOCIAL_CONTENT_MODERATION_REJECTED',
      posts: '0',
    },
  ])('applies the deterministic $name branch', async (testCase) => {
    const provider = new FixtureModerationProvider(() =>
      completedModeration(testCase.categories),
    );
    const app = fixture.createApp(true, provider);
    const user = await fixture.register(`policy_${testCase.name}`);
    const workoutId = await fixture.createWorkout(user.user.id);

    const response = await fixture.createPost(app, user, workoutId, {
      caption: `Policy ${testCase.name}`,
    });
    expect(response.statusCode).toBe(testCase.status);
    if (testCase.code) {
      expect(response.json()).toMatchObject({
        error: { code: testCase.code },
      });
    }
    const postCount = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_workout_posts;',
    );
    expect(postCount.rows[0]?.count).toBe(testCase.posts);
    expect(provider.calls).toHaveLength(1);
  });

  it.each([
    {
      name: 'timeout',
      result: {
        status: 'timeout' as const,
        failureCode: 'provider_timeout' as const,
        retryable: true,
        latencyMs: 5,
      },
      code: 'SOCIAL_CONTENT_MODERATION_TIMEOUT',
      status: 504,
    },
    {
      name: 'retry exhaustion',
      result: {
        status: 'retryable_failure' as const,
        failureCode: 'provider_retry_exhausted' as const,
        retryable: true,
        latencyMs: 5,
      },
      code: 'SOCIAL_CONTENT_MODERATION_RETRYABLE_FAILURE',
      status: 503,
    },
  ])('returns bounded $name without side effects', async (testCase) => {
    const provider = new FixtureModerationProvider(() => testCase.result);
    const app = fixture.createApp(true, provider);
    const user = await fixture.register(`failure_${randomUUID().slice(0, 8)}`);
    const workoutId = await fixture.createWorkout(user.user.id);

    const response = await fixture.createPost(app, user, workoutId, {
      caption: 'Retryable content',
    });
    expect(response.statusCode).toBe(testCase.status);
    expect(response.json()).toMatchObject({
      error: { code: testCase.code },
    });
    expect(provider.calls).toHaveLength(2);

    const run = await fixture.pool.query<{
      attempts: number;
      terminal_state: string;
    }>('select attempts, terminal_state from social_content_moderation_runs;');
    expect(run.rows[0]).toEqual({
      attempts: 2,
      terminal_state:
        testCase.name === 'timeout' ? 'timeout' : 'retryable_failure',
    });
  });

  it('rejects malformed or unknown-version provider output after bounded repair', async () => {
    const provider = new FixtureModerationProvider((input) => ({
      status: 'completed',
      provider: 'private-fixture-provider',
      model: 'private-fixture-model',
      latencyMs: 3,
      output: {
        schemaVersion: input.attempt === 1 ? 2 : 1,
        policyVersion: 'social-text-v1',
        categories: [],
        unknownCriticalField: true,
      },
    }));
    const app = fixture.createApp(true, provider);
    const user = await fixture.register('invalid_result');
    const workoutId = await fixture.createWorkout(user.user.id);

    const response = await fixture.createPost(app, user, workoutId, {
      caption: 'Strict parsing',
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_CONTENT_MODERATION_INVALID_RESULT' },
    });
    expect(provider.calls).toHaveLength(2);
    expect(JSON.stringify(response.json())).not.toContain(
      'unknownCriticalField',
    );
    expect(JSON.stringify(response.json())).not.toContain('private-fixture');
  });

  it('replays an allowed post deterministically and rejects key reuse with new text', async () => {
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const user = await fixture.register('moderation_replay');
    const workoutId = await fixture.createWorkout(user.user.id);
    const idempotencyKey = `post-${randomUUID()}`;

    const first = await fixture.createPost(app, user, workoutId, {
      caption: 'Same caption',
      idempotencyKey,
    });
    const replay = await fixture.createPost(app, user, workoutId, {
      caption: 'Same caption',
      idempotencyKey,
    });
    const reuse = await fixture.createPost(app, user, workoutId, {
      caption: 'Different caption',
      idempotencyKey,
    });

    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      post: { id: (first.json() as { post: { id: string } }).post.id },
    });
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE' },
    });
    expect(provider.calls).toHaveLength(1);

    const runs = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_content_moderation_runs;',
    );
    expect(runs.rows[0]?.count).toBe('1');
  });

  it('keeps ownership validation ahead of provider calls', async () => {
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const owner = await fixture.register('moderation_owner');
    const other = await fixture.register('moderation_other');
    const workoutId = await fixture.createWorkout(owner.user.id);

    const response = await fixture.createPost(app, other, workoutId, {
      caption: 'Not my workout',
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_SOURCE_NOT_FOUND' },
    });
    expect(provider.calls).toHaveLength(0);
  });
});
