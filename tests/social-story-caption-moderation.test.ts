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
  'story-caption-moderation-access-secret-000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'story-caption-moderation-refresh-secret-00000000001';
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

runTests('Story caption moderation', () => {
  const fixture = new SocialContentModerationFixture(
    databaseUrl!,
    'smart_fitness_backend_story_caption_moderation_test',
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

  const createStory = async (
    app: ReturnType<typeof fixture.createApp>,
    accessToken: string,
    media: { assetId: string; stateVersion: number },
    caption: string,
    idempotencyKey = `story-${randomUUID()}`,
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey,
        caption,
        image: {
          schemaVersion: 1,
          assetId: media.assetId,
          expectedStateVersion: media.stateVersion,
        },
      },
    });

  it('moderates and persists the normalized allowed Story caption', async () => {
    const owner = await fixture.register('story_caption_allowed');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await createStory(
      app,
      owner.accessToken,
      media,
      '  Strong session today  ',
    );
    expect(response.statusCode).toBe(200);
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]).toMatchObject({
      surface: 'story_caption',
      normalizedText: 'Strong session today',
    });

    const storyId = (response.json() as { story: { id: string } }).story.id;
    const caption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/caption`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(caption.statusCode).toBe(200);
    expect(caption.json()).toEqual({
      schemaVersion: 1,
      storyId,
      caption: 'Strong session today',
    });

    const runs = await fixture.pool.query<{
      surface: string;
      decision: string;
      terminal_state: string;
    }>(
      `select surface, decision, terminal_state
       from social_content_moderation_runs;`,
    );
    expect(runs.rows).toEqual([
      {
        surface: 'story_caption',
        decision: 'allow',
        terminal_state: 'completed',
      },
    ]);
  });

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
    'creates no Story and leaves the approved image attachable on $name',
    async (testCase) => {
      const owner = await fixture.register(`story_caption_${testCase.name}`);
      const media = await insertApprovedStoryMedia(owner.user.id);
      const app = fixture.createApp(true, testCase.provider());

      const rejected = await createStory(
        app,
        owner.accessToken,
        media,
        'Moderated Story caption',
      );
      expect(rejected.statusCode).toBe(testCase.status);
      expect(rejected.json()).toMatchObject({
        error: { code: testCase.code },
      });

      const state = await fixture.pool.query<{
        stories: string;
        media_state: string;
      }>(
        `select
          (select count(*) from social_stories)::text as stories,
          (select state from social_media_assets where id = $1)::text as media_state;`,
        [media.assetId],
      );
      expect(state.rows[0]).toEqual({
        stories: '0',
        media_state: 'approved',
      });

      const allowed = await createStory(
        fixture.disabledApp,
        owner.accessToken,
        media,
        'Safe retry caption',
        `story-retry-${randomUUID()}`,
      );
      expect(allowed.statusCode).toBe(200);
    },
  );

  it('maps changed caption reuse to the existing Story idempotency error', async () => {
    const owner = await fixture.register('story_caption_reuse');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const idempotencyKey = `story-${randomUUID()}`;

    const first = await createStory(
      app,
      owner.accessToken,
      media,
      'First caption',
      idempotencyKey,
    );
    const reuse = await createStory(
      app,
      owner.accessToken,
      media,
      'Changed caption',
      idempotencyKey,
    );

    expect(first.statusCode).toBe(200);
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE' },
    });
    expect(provider.calls).toHaveLength(1);
  });
});
