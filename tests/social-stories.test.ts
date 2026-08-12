import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'stories-access-secret-000000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'stories-refresh-secret-00000000000000000000002';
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

type StoryResponse = {
  story: {
    schemaVersion: 1;
    id: string;
    viewed: boolean;
    createdAt: string;
    expiresAt: string;
    image: SocialMediaPublicDescriptor;
  };
};

runTests('Social Stories', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_social_stories_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const application = () => fixture.createApp(true);

  const createProfile = async (
    app: ReturnType<typeof fixture.createApp>,
    accessToken: string,
    username: string,
  ) => {
    const response = await app.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(accessToken),
      payload: { username, displayName: username },
    });
    expect(response.statusCode).toBe(200);
  };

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
    return { assetId, descriptor, stateVersion };
  };

  const createStory = async (
    app: ReturnType<typeof fixture.createApp>,
    accessToken: string,
    media: { assetId: string; stateVersion: number },
    idempotencyKey = `story-${randomUUID()}`,
    caption?: string | null,
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey,
        ...(caption !== undefined ? { caption } : {}),
        image: {
          schemaVersion: 1,
          assetId: media.assetId,
          expectedStateVersion: media.stateVersion,
        },
      },
    });

  it('publishes for Following only, exposes captions safely, records viewed state idempotently, and honors blocks', async () => {
    const app = application();
    const owner = await fixture.register('story_owner');
    const follower = await fixture.register('story_follower');
    const outsider = await fixture.register('story_outsider');
    await createProfile(app, owner.accessToken, 'story_owner');
    await createProfile(app, follower.accessToken, 'story_follower');
    await createProfile(app, outsider.accessToken, 'story_outsider');

    const media = await insertApprovedStoryMedia(owner.user.id);
    const idempotencyKey = `story-${randomUUID()}`;
    const first = await createStory(
      app,
      owner.accessToken,
      media,
      idempotencyKey,
      'Leg day complete',
    );
    const replay = await createStory(
      app,
      owner.accessToken,
      media,
      idempotencyKey,
      'Leg day complete',
    );
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    const firstBody = first.json() as StoryResponse;
    const replayBody = replay.json() as StoryResponse;
    expect(replayBody.story.id).toBe(firstBody.story.id);
    expect(firstBody.story.image).toEqual(media.descriptor);
    expect(firstBody.story.viewed).toBe(false);
    expect(firstBody.story).not.toHaveProperty('caption');
    expect(
      new Date(firstBody.story.expiresAt).getTime() -
        new Date(firstBody.story.createdAt).getTime(),
    ).toBe(24 * 60 * 60 * 1000);

    const ownerCaption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}/caption`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(ownerCaption.statusCode).toBe(200);
    expect(ownerCaption.json()).toEqual({
      schemaVersion: 1,
      storyId: firstBody.story.id,
      caption: 'Leg day complete',
    });

    const outsiderRead = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}`,
      headers: fixture.auth(outsider.accessToken),
    });
    expect(outsiderRead.statusCode).toBe(404);
    const outsiderCaption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}/caption`,
      headers: fixture.auth(outsider.accessToken),
    });
    expect(outsiderCaption.statusCode).toBe(404);

    const follow = await app.inject({
      method: 'POST',
      url: '/v1/social/profiles/story_owner/follow',
      headers: fixture.auth(follower.accessToken),
    });
    expect(follow.statusCode).toBe(200);

    const followerCaption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}/caption`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(followerCaption.statusCode).toBe(200);
    expect(followerCaption.json()).toMatchObject({
      caption: 'Leg day complete',
    });

    const beforeView = await app.inject({
      method: 'GET',
      url: '/v1/social/stories',
      headers: fixture.auth(follower.accessToken),
    });
    expect(beforeView.statusCode).toBe(200);
    expect(beforeView.json()).toMatchObject({
      items: [{ id: firstBody.story.id, viewed: false }],
      nextCursor: null,
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const view = await app.inject({
        method: 'POST',
        url: `/v1/social/stories/${firstBody.story.id}/view`,
        headers: fixture.auth(follower.accessToken),
      });
      expect(view.statusCode).toBe(200);
      expect(view.json()).toEqual({ success: true });
    }
    const { rows: viewRows } = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_story_views where story_id = $1 and viewer_user_id = $2;',
      [firstBody.story.id, follower.user.id],
    );
    expect(Number(viewRows[0]?.count)).toBe(1);

    const afterView = await app.inject({
      method: 'GET',
      url: '/v1/social/stories',
      headers: fixture.auth(follower.accessToken),
    });
    expect(afterView.statusCode).toBe(200);
    expect(afterView.json()).toMatchObject({
      items: [{ id: firstBody.story.id, viewed: true }],
    });

    const block = await app.inject({
      method: 'POST',
      url: '/v1/social/profiles/story_follower/block',
      headers: fixture.auth(owner.accessToken),
    });
    expect(block.statusCode).toBe(200);
    const blockedRead = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(blockedRead.statusCode).toBe(404);
    const blockedCaption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${firstBody.story.id}/caption`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(blockedCaption.statusCode).toBe(404);
    const blockedList = await app.inject({
      method: 'GET',
      url: '/v1/social/stories',
      headers: fixture.auth(follower.accessToken),
    });
    expect(blockedList.statusCode).toBe(200);
    expect(blockedList.json()).toMatchObject({ items: [] });
  });

  it('archives an expired Story and retains its managed image', async () => {
    const app = application();
    const owner = await fixture.register('story_expiry_owner');
    await createProfile(app, owner.accessToken, 'story_expiry_owner');
    const media = await insertApprovedStoryMedia(owner.user.id);
    const created = await createStory(app, owner.accessToken, media);
    expect(created.statusCode).toBe(200);
    const storyId = (created.json() as StoryResponse).story.id;

    const { rows: cleanupBefore } = await fixture.pool.query<{
      target: string;
      expected_state_version: number;
    }>(
      `select target, expected_state_version
       from social_media_cleanup_operations
       where asset_id = $1
       order by target, expected_state_version;`,
      [media.assetId],
    );

    await fixture.pool.query(
      `update social_stories
       set created_at = now() - interval '25 hours',
           expires_at = now() - interval '1 hour'
       where id = $1;`,
      [storyId],
    );

    const list = await app.inject({
      method: 'GET',
      url: '/v1/social/stories',
      headers: fixture.auth(owner.accessToken),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ items: [] });

    const { rows: storyRows } = await fixture.pool.query<{
      archived_at: Date | null;
      deleted_at: Date | null;
    }>(
      'select archived_at, deleted_at from social_stories where id = $1;',
      [storyId],
    );
    expect(storyRows[0]?.archived_at).not.toBeNull();
    expect(storyRows[0]?.deleted_at).toBeNull();

    const { rows: mediaRows } = await fixture.pool.query<{
      state: string;
      state_reason_code: string | null;
      public_descriptor: unknown;
    }>(
      `select state, state_reason_code, public_descriptor
       from social_media_assets where id = $1;`,
      [media.assetId],
    );
    expect(mediaRows[0]).toMatchObject({
      state: 'approved',
      state_reason_code: null,
      public_descriptor: media.descriptor,
    });

    const { rows: cleanupAfter } = await fixture.pool.query<{
      target: string;
      expected_state_version: number;
    }>(
      `select target, expected_state_version
       from social_media_cleanup_operations
       where asset_id = $1
       order by target, expected_state_version;`,
      [media.assetId],
    );
    expect(cleanupAfter).toEqual(cleanupBefore);

    const expiredRead = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(expiredRead.statusCode).toBe(404);
    const expiredCaption = await app.inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/caption`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(expiredCaption.statusCode).toBe(404);
    const expiredView = await app.inject({
      method: 'POST',
      url: `/v1/social/stories/${storyId}/view`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(expiredView.statusCode).toBe(404);
  });

  it('deletes an owned Story and rejects idempotency-key reuse for another image or caption', async () => {
    const app = application();
    const owner = await fixture.register('story_delete_owner');
    await createProfile(app, owner.accessToken, 'story_delete_owner');
    const firstMedia = await insertApprovedStoryMedia(owner.user.id);
    const secondMedia = await insertApprovedStoryMedia(owner.user.id);
    const idempotencyKey = `story-${randomUUID()}`;
    const created = await createStory(
      app,
      owner.accessToken,
      firstMedia,
      idempotencyKey,
      'Original caption',
    );
    expect(created.statusCode).toBe(200);
    const storyId = (created.json() as StoryResponse).story.id;

    const reusedKey = await createStory(
      app,
      owner.accessToken,
      secondMedia,
      idempotencyKey,
      'Original caption',
    );
    expect(reusedKey.statusCode).toBe(409);
    expect(reusedKey.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE' },
    });

    const reusedCaption = await createStory(
      app,
      owner.accessToken,
      firstMedia,
      idempotencyKey,
      'Changed caption',
    );
    expect(reusedCaption.statusCode).toBe(409);
    expect(reusedCaption.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE' },
    });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/social/stories/${storyId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ success: true });
    const { rows } = await fixture.pool.query<{
      state: string;
      state_reason_code: string | null;
    }>(
      'select state, state_reason_code from social_media_assets where id = $1;',
      [firstMedia.assetId],
    );
    expect(rows[0]).toMatchObject({
      state: 'deleted',
      state_reason_code: 'user_deleted',
    });
  });
});
