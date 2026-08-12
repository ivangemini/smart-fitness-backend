import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import {
  completedModeration,
  FixtureModerationProvider,
  moderationSignal,
  SocialContentModerationFixture,
} from './helpers/social-content-moderation-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'story-reply-moderation-access-secret-0000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'story-reply-moderation-refresh-secret-000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

const buildVariant = (
  assetId: string,
  name: SocialMediaVariantName,
  width: number,
  height: number,
) => {
  const contentHash = createHash('sha256')
    .update(`${assetId}:${name}`)
    .digest('hex');
  return {
    width,
    height,
    mimeType: 'image/jpeg' as const,
    contentHash,
    url: `https://media.test.invalid/public/social-media/v1/${assetId}/${name}/${contentHash}.jpg`,
  };
};

const buildStoryDescriptor = (
  assetId: string,
): SocialMediaPublicDescriptor => ({
  schemaVersion: 1,
  assetId,
  assetType: 'story_image',
  width: 1080,
  height: 1920,
  aspectRatio: 1080 / 1920,
  placeholder: { type: 'average_color', value: '#345678' },
  variants: {
    post_320: buildVariant(assetId, 'post_320', 180, 320),
    post_640: buildVariant(assetId, 'post_640', 360, 640),
    post_1080: buildVariant(assetId, 'post_1080', 608, 1080),
    post_1440: buildVariant(assetId, 'post_1440', 810, 1440),
  },
});

runTests('Story reply moderation', () => {
  const fixture = new SocialContentModerationFixture(
    databaseUrl!,
    'smart_fitness_backend_story_reply_moderation_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const insertApprovedStoryMedia = async (userId: string) => {
    const assetId = randomUUID();
    const descriptor = buildStoryDescriptor(assetId);
    const stateVersion = 6;
    const normalizedHash = createHash('sha256')
      .update(`master:${assetId}`)
      .digest('hex');
    await fixture.pool.query(
      `insert into social_media_assets
       (id, user_id, asset_type, state, state_version, idempotency_key,
        request_hash, normalization_version, normalized_master_object_key,
        normalized_media_type, normalized_byte_size, normalized_width,
        normalized_height, normalized_pixel_count, normalized_sha256,
        normalized_at, media_moderation_schema_version,
        media_moderation_policy_version, media_classifier_parser_version,
        media_ocr_parser_version, media_moderation_decision,
        media_moderation_attempts, media_moderation_latency_ms, moderated_at,
        delivery_version, delivery_started_at, delivery_generated_at,
        public_descriptor, approved_at)
       values ($1, $2, 'story_image', 'approved', $3, $4, $5, 1, $6,
        'image/jpeg', 2048, 1080, 1920, 2073600, $7,
        now() - interval '3 minutes', 1, 'social-image-v1', 1, 1,
        'allow', 1, 10, now() - interval '2 minutes', 1,
        now() - interval '90 seconds', now() - interval '60 seconds',
        $8::jsonb, now());`,
      [
        assetId,
        userId,
        stateVersion,
        `story-media-${randomUUID()}`,
        createHash('sha256').update(assetId).digest('hex'),
        `private/moderation/v1/${userId}/${assetId}/${normalizedHash}.jpg`,
        normalizedHash,
        JSON.stringify(descriptor),
      ],
    );
    return { assetId, stateVersion };
  };

  const prepareReplyTarget = async () => {
    const ownerName = `reply_owner_${randomUUID().slice(0, 8)}`;
    const viewerName = `reply_viewer_${randomUUID().slice(0, 8)}`;
    const owner = await fixture.register(ownerName);
    const viewer = await fixture.register(viewerName);

    const follow = await fixture.disabledApp.inject({
      method: 'POST',
      url: `/v1/social/profiles/${ownerName}/follow`,
      headers: fixture.auth(viewer.accessToken),
    });
    expect(follow.statusCode).toBe(200);

    const media = await insertApprovedStoryMedia(owner.user.id);
    const story = await fixture.disabledApp.inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(owner.accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-${randomUUID()}`,
        image: {
          schemaVersion: 1,
          assetId: media.assetId,
          expectedStateVersion: media.stateVersion,
        },
      },
    });
    expect(story.statusCode).toBe(200);

    return {
      owner,
      viewer,
      storyId: (story.json() as { story: { id: string } }).story.id,
    };
  };

  const countReplySideEffects = async () => {
    const result = await fixture.pool.query<{
      replies: string;
      notifications: string;
    }>(`select
      (select count(*) from social_story_replies)::text as replies,
      (select count(*) from social_notifications where type = 'story_reply')::text
        as notifications;`);
    return result.rows[0];
  };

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
        new FixtureModerationProvider(() =>
          completedModeration([
            moderationSignal(
              'dangerous_fitness_or_medical_content',
              'high',
              'critical',
              ['dangerous_medical_instruction'],
            ),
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
  ])('creates no reply or notification on $name', async (testCase) => {
    const { viewer, storyId } = await prepareReplyTarget();
    const app = fixture.createApp(true, testCase.buildProvider());

    const response = await app.inject({
      method: 'POST',
      url: `/v1/social/stories/${storyId}/replies`,
      headers: fixture.auth(viewer.accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-reply-${randomUUID()}`,
        body: 'Moderated Story reply',
      },
    });

    expect(response.statusCode).toBe(testCase.status);
    expect(response.json()).toMatchObject({ error: { code: testCase.code } });
    expect(await countReplySideEffects()).toEqual({
      replies: '0',
      notifications: '0',
    });
  });

  it('normalizes an allowed reply, persists once and binds idempotency to the body', async () => {
    const { viewer, storyId } = await prepareReplyTarget();
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const idempotencyKey = `story-reply-${randomUUID()}`;

    const submit = (body: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/replies`,
        headers: fixture.auth(viewer.accessToken),
        payload: { schemaVersion: 1, idempotencyKey, body },
      });

    const first = await submit('  Useful feedback  ');
    const replay = await submit('Useful feedback');
    const reuse = await submit('Changed feedback');

    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_REPLY_IDEMPOTENCY_KEY_REUSE' },
    });
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]).toMatchObject({
      surface: 'story_reply',
      normalizedText: 'Useful feedback',
    });
    expect(replay.json()).toMatchObject({
      id: (first.json() as { id: string }).id,
      body: 'Useful feedback',
    });
    expect(await countReplySideEffects()).toEqual({
      replies: '1',
      notifications: '1',
    });
  });

  it('checks Story visibility before sending reply text to the moderation provider', async () => {
    const { owner, viewer, storyId } = await prepareReplyTarget();
    await fixture.pool.query(
      `insert into social_blocks (blocker_user_id, blocked_user_id)
       values ($1, $2);`,
      [owner.user.id, viewer.user.id],
    );
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/social/stories/${storyId}/replies`,
      headers: fixture.auth(viewer.accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-reply-${randomUUID()}`,
        body: 'Must stay private from provider',
      },
    });

    expect(response.statusCode).toBe(404);
    expect(provider.calls).toHaveLength(0);
    expect(await countReplySideEffects()).toEqual({
      replies: '0',
      notifications: '0',
    });
  });

  it('revalidates Story authority after moderation before persisting the reply', async () => {
    const { viewer, storyId } = await prepareReplyTarget();
    const provider = new FixtureModerationProvider(async () => {
      await fixture.pool.query(
        `update social_stories
         set created_at = now() - interval '25 hours',
             expires_at = now() - interval '1 hour'
         where id = $1;`,
        [storyId],
      );
      return completedModeration();
    });
    const app = fixture.createApp(true, provider);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/social/stories/${storyId}/replies`,
      headers: fixture.auth(viewer.accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-reply-${randomUUID()}`,
        body: 'Allowed before the Story expires',
      },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_NOT_FOUND' },
    });
    expect(provider.calls).toHaveLength(1);
    expect(await countReplySideEffects()).toEqual({
      replies: '0',
      notifications: '0',
    });
  });
});
