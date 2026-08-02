import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { assertModerationHash } from '../src/modules/content-moderation/index.js';
import {
  completedModeration,
  FixtureModerationProvider,
  moderationSignal,
  SocialContentModerationFixture,
} from './helpers/social-content-moderation-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'moderation-surface-access-secret-00000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'moderation-surface-refresh-secret-0000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('Social moderated text surfaces', () => {
  const fixture = new SocialContentModerationFixture(databaseUrl!);

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const preparePost = async () => {
    const author = await fixture.register(`author_${randomUUID().slice(0, 8)}`);
    const commenter = await fixture.register(
      `commenter_${randomUUID().slice(0, 8)}`,
    );
    const workoutId = await fixture.createWorkout(author.user.id);
    const response = await fixture.createPost(
      fixture.disabledApp,
      author,
      workoutId,
      { caption: 'Published baseline' },
    );
    expect(response.statusCode).toBe(200);
    return {
      author,
      commenter,
      postId: (response.json() as { post: { id: string } }).post.id,
    };
  };

  it.each([
    {
      name: 'review',
      provider: () =>
        new FixtureModerationProvider(() =>
          completedModeration([
            moderationSignal('harassment', 'medium', 'medium', [
              'targeted_harassment',
            ]),
          ]),
        ),
      status: 409,
      code: 'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED',
    },
    {
      name: 'reject',
      provider: () =>
        new FixtureModerationProvider(() =>
          completedModeration([
            moderationSignal('hate', 'high', 'high', [
              'hateful_or_dehumanizing_content',
            ]),
          ]),
        ),
      status: 422,
      code: 'SOCIAL_CONTENT_MODERATION_REJECTED',
    },
    {
      name: 'unavailable',
      provider: () => undefined,
      status: 503,
      code: 'SOCIAL_CONTENT_MODERATION_UNAVAILABLE',
    },
  ])(
    'creates no comment, notification, or counter side effects for $name',
    async (testCase) => {
      const { commenter, postId } = await preparePost();
      const provider = testCase.provider();
      const app = fixture.createApp(true, provider);

      const response = await app.inject({
        method: 'POST',
        url: `/v1/social/workout-posts/${postId}/comments`,
        headers: fixture.auth(commenter.accessToken),
        payload: {
          body: 'Moderated comment',
          idempotencyKey: `comment-${randomUUID()}`,
        },
      });
      expect(response.statusCode).toBe(testCase.status);
      expect(response.json()).toMatchObject({
        error: { code: testCase.code },
      });

      const counts = await fixture.pool.query<{
        comments: string;
        notifications: string;
      }>(`select
        (select count(*) from social_workout_comments)::text as comments,
        (select count(*) from social_notifications)::text as notifications;`);
      expect(counts.rows[0]).toEqual({
        comments: '0',
        notifications: '0',
      });
    },
  );

  it('keeps comment insert and notification idempotent after allow', async () => {
    const { commenter, postId } = await preparePost();
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const idempotencyKey = `comment-${randomUUID()}`;

    const submit = (body: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/social/workout-posts/${postId}/comments`,
        headers: fixture.auth(commenter.accessToken),
        payload: { body, idempotencyKey },
      });
    const first = await submit('Useful feedback');
    const replay = await submit('Useful feedback');
    const reuse = await submit('Changed feedback');

    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE' },
    });
    expect(provider.calls).toHaveLength(1);

    const counts = await fixture.pool.query<{
      comments: string;
      notifications: string;
    }>(`select
      (select count(*) from social_workout_comments)::text as comments,
      (select count(*) from social_notifications)::text as notifications;`);
    expect(counts.rows[0]).toEqual({ comments: '1', notifications: '1' });
  });

  it('gives block visibility rules precedence over the provider', async () => {
    const { author, commenter, postId } = await preparePost();
    await fixture.pool.query(
      `insert into social_blocks (blocker_user_id, blocked_user_id)
       values ($1, $2);`,
      [author.user.id, commenter.user.id],
    );
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: fixture.auth(commenter.accessToken),
      payload: {
        body: 'Should never reach provider',
        idempotencyKey: `comment-${randomUUID()}`,
      },
    });
    expect(response.statusCode).toBe(403);
    expect(provider.calls).toHaveLength(0);
  });

  it('gives active profile restrictions precedence over the provider', async () => {
    const user = await fixture.register('restricted_profile');
    await fixture.pool.query(
      `insert into social_moderation_restrictions
       (target_type, target_user_id, target_key, hidden_by, hidden_reason)
       values ('profile', $1, $2, 'operator.test', 'policy_violation');`,
      [user.user.id, `profile:${user.user.id}`],
    );
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await app.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(user.accessToken),
      payload: {
        username: 'restricted_profile',
        displayName: 'Should not be moderated',
      },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_NOT_FOUND' },
    });
    expect(provider.calls).toHaveLength(0);
  });

  it('gives comment rate limits precedence over the provider', async () => {
    const { commenter, postId } = await preparePost();
    await fixture.pool.query(
      `insert into social_write_rate_limits
       (user_id, policy_key, window_seconds, window_started_at, request_count)
       values (
         $1,
         'comment_create_10m',
         600,
         to_timestamp(floor(extract(epoch from now()) / 600) * 600),
         20
       );`,
      [commenter.user.id],
    );
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/social/workout-posts/${postId}/comments`,
      headers: fixture.auth(commenter.accessToken),
      payload: {
        body: 'Rate limited before moderation',
        idempotencyKey: `comment-${randomUUID()}`,
      },
    });
    expect(response.statusCode).toBe(429);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_RATE_LIMITED' },
    });
    expect(provider.calls).toHaveLength(0);
  });

  it.each([
    {
      name: 'review',
      buildProvider: () =>
        new FixtureModerationProvider(() =>
          completedModeration([
            moderationSignal('harassment', 'medium', 'medium', [
              'targeted_harassment',
            ]),
          ]),
        ),
      status: 409,
      code: 'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED',
    },
    {
      name: 'reject',
      buildProvider: () =>
        new FixtureModerationProvider((input) =>
          input.surface === 'profile_username'
            ? completedModeration()
            : completedModeration([
                moderationSignal('hate', 'high', 'high', [
                  'hateful_or_dehumanizing_content',
                ]),
              ]),
        ),
      status: 422,
      code: 'SOCIAL_CONTENT_MODERATION_REJECTED',
    },
    {
      name: 'unavailable',
      buildProvider: () => undefined,
      status: 503,
      code: 'SOCIAL_CONTENT_MODERATION_UNAVAILABLE',
    },
  ])('preserves the approved profile on $name', async (testCase) => {
    const user = await fixture.register(`profile_${testCase.name}`);
    const app = fixture.createApp(true, testCase.buildProvider());

    const update = await app.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(user.accessToken),
      payload: {
        username: `profile_${testCase.name}`,
        displayName: 'Proposed display name',
        bio: 'Proposed biography',
      },
    });
    expect(update.statusCode).toBe(testCase.status);
    expect(update.json()).toMatchObject({
      error: { code: testCase.code },
    });

    const current = await fixture.disabledApp.inject({
      method: 'GET',
      url: '/v1/social/profile',
      headers: fixture.auth(user.accessToken),
    });
    expect(current.statusCode).toBe(200);
    expect(current.json()).toMatchObject({
      profile: {
        displayName: `profile_${testCase.name}`,
        bio: null,
      },
    });
  });

  it('deletes owned moderation audit rows through the account cascade', async () => {
    const password = 'StrongPass123!';
    const user = await fixture.register('cascade_profile', password);
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const update = await app.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(user.accessToken),
      payload: {
        username: 'cascade_profile',
        bio: 'Approved moderated bio',
      },
    });
    expect(update.statusCode).toBe(200);
    const before = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_content_moderation_runs;',
    );
    expect(Number(before.rows[0]?.count)).toBeGreaterThan(0);

    const deletion = await fixture.disabledApp.inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: fixture.auth(user.accessToken),
      payload: { password },
    });
    expect(deletion.statusCode).toBe(200);
    const after = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_content_moderation_runs;',
    );
    expect(after.rows[0]?.count).toBe('0');
  });

  it('rejects a stale moderation hash before persistence is allowed', () => {
    expect(() =>
      assertModerationHash(
        'workout_caption',
        'new edited caption',
        '0'.repeat(64),
      ),
    ).toThrowError(
      expect.objectContaining({
        code: 'SOCIAL_CONTENT_MODERATION_STALE_RESULT',
      }),
    );
  });
});
