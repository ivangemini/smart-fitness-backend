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
  'story-overlay-access-secret-0000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'story-overlay-refresh-secret-000000000000000000001';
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

type MediaFixture = { assetId: string; stateVersion: number };
type Placement = 'top' | 'center' | 'bottom';

runTests('Story text overlay', () => {
  const fixture = new SocialContentModerationFixture(
    databaseUrl!,
    'smart_fitness_backend_story_overlay_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const insertApprovedStoryMedia = async (
    userId: string,
  ): Promise<MediaFixture> => {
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
    media: MediaFixture,
    overlay?: { text: string; placement: Placement },
    idempotencyKey = `story-${randomUUID()}`,
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey,
        ...(overlay
          ? {
              overlay: {
                schemaVersion: 1,
                text: overlay.text,
                placement: overlay.placement,
              },
            }
          : {}),
        image: {
          schemaVersion: 1,
          assetId: media.assetId,
          expectedStateVersion: media.stateVersion,
        },
      },
    });

  it('moderates, normalizes, persists and reads an overlay without changing the base Story DTO', async () => {
    const owner = await fixture.register('story_overlay_allowed');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);

    const response = await createStory(app, owner.accessToken, media, {
      text: '  New personal record  ',
      placement: 'center',
    });
    expect(response.statusCode).toBe(200);
    const story = (response.json() as { story: Record<string, unknown> }).story;
    expect(story).not.toHaveProperty('overlay');
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]).toMatchObject({
      surface: 'story_overlay_text',
      normalizedText: 'New personal record',
    });

    const storyId = String(story.id);
    const overlay = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(overlay.statusCode).toBe(200);
    expect(overlay.json()).toEqual({
      schemaVersion: 1,
      storyId,
      overlay: {
        schemaVersion: 1,
        text: 'New personal record',
        placement: 'center',
      },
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
        surface: 'story_overlay_text',
        decision: 'allow',
        terminal_state: 'completed',
      },
    ]);

    const invalidMedia = await insertApprovedStoryMedia(owner.user.id);
    await expect(
      fixture.pool.query(
        `insert into social_stories
         (user_id, media_asset_id, idempotency_key, overlay_text,
          created_at, expires_at)
         values ($1, $2, $3, 'broken pair', now(), now() + interval '24 hours');`,
        [owner.user.id, invalidMedia.assetId, `invalid-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('returns null for a Story without an overlay', async () => {
    const owner = await fixture.register('story_overlay_none');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const created = await createStory(
      fixture.disabledApp,
      owner.accessToken,
      media,
    );
    expect(created.statusCode).toBe(200);
    const storyId = (created.json() as { story: { id: string } }).story.id;

    const overlay = await fixture.disabledApp.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(overlay.statusCode).toBe(200);
    expect(overlay.json()).toEqual({
      schemaVersion: 1,
      storyId,
      overlay: null,
    });
  });

  it('reuses Story visibility, block and expiry authority for overlay reads', async () => {
    const owner = await fixture.register('story_overlay_owner');
    const follower = await fixture.register('story_overlay_follower');
    const outsider = await fixture.register('story_overlay_outsider');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const created = await createStory(
      fixture.disabledApp,
      owner.accessToken,
      media,
      { text: 'Visible to following', placement: 'top' },
    );
    expect(created.statusCode).toBe(200);
    const storyId = (created.json() as { story: { id: string } }).story.id;

    const outsiderRead = await fixture.disabledApp.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(outsider.accessToken),
    });
    expect(outsiderRead.statusCode).toBe(404);

    const follow = await fixture.disabledApp.inject({
      method: 'POST',
      url: '/v1/social/profiles/story_overlay_owner/follow',
      headers: fixture.auth(follower.accessToken),
    });
    expect(follow.statusCode).toBe(200);
    const followerRead = await fixture.disabledApp.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(followerRead.statusCode).toBe(200);

    const block = await fixture.disabledApp.inject({
      method: 'POST',
      url: '/v1/social/profiles/story_overlay_follower/block',
      headers: fixture.auth(owner.accessToken),
    });
    expect(block.statusCode).toBe(200);
    const blockedRead = await fixture.disabledApp.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(blockedRead.statusCode).toBe(404);

    await fixture.pool.query(
      `update social_stories
       set created_at = now() - interval '25 hours',
           expires_at = now() - interval '1 hour'
       where id = $1;`,
      [storyId],
    );
    const expiredRead = await fixture.disabledApp.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/overlay`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(expiredRead.statusCode).toBe(404);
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
    'fails closed without consuming the managed image on $name',
    async (testCase) => {
      const owner = await fixture.register(`story_overlay_${testCase.name}`);
      const media = await insertApprovedStoryMedia(owner.user.id);
      const app = fixture.createApp(true, testCase.provider());

      const rejected = await createStory(app, owner.accessToken, media, {
        text: 'Moderated overlay',
        placement: 'bottom',
      });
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
    },
  );

  it('binds overlay placement into Story idempotency identity', async () => {
    const owner = await fixture.register('story_overlay_reuse');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const provider = new FixtureModerationProvider(() => completedModeration());
    const app = fixture.createApp(true, provider);
    const idempotencyKey = `story-${randomUUID()}`;

    const first = await createStory(
      app,
      owner.accessToken,
      media,
      { text: 'Same text', placement: 'top' },
      idempotencyKey,
    );
    const reuse = await createStory(
      app,
      owner.accessToken,
      media,
      { text: 'Same text', placement: 'bottom' },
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
