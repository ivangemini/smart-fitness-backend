import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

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
    id: string;
    createdAt: string;
    expiresAt: string;
  };
};

type HighlightResponse = {
  id: string;
  title: string;
};

runTests('Stories S10 expansion API', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_s10_expansion_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const app = () => fixture.authApp;

  const createProfile = async (accessToken: string, username: string) => {
    const response = await app().inject({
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
    return { assetId, stateVersion };
  };

  const createStory = async (
    accessToken: string,
    userId: string,
    audience: 'following' | 'close_friends',
  ) => {
    const media = await insertApprovedStoryMedia(userId);
    const response = await app().inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-${randomUUID()}`,
        audience,
        image: {
          schemaVersion: 1,
          assetId: media.assetId,
          expectedStateVersion: media.stateVersion,
        },
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as StoryResponse;
  };

  it(
    'enforces Close Friends visibility and owner-only viewer/reply activity',
    async () => {
      const owner = await fixture.register('s10_owner');
      const friend = await fixture.register('s10_friend');
      const outsider = await fixture.register('s10_outsider');
      await createProfile(owner.accessToken, 's10_owner');
      await createProfile(friend.accessToken, 's10_friend');
      await createProfile(outsider.accessToken, 's10_outsider');

      const follow = await app().inject({
        method: 'POST',
        url: '/v1/social/profiles/s10_owner/follow',
        headers: fixture.auth(friend.accessToken),
      });
      expect(follow.statusCode).toBe(200);

      const closeFriend = await app().inject({
        method: 'PUT',
        url: '/v1/social/stories/close-friends/s10_friend',
        headers: fixture.auth(owner.accessToken),
      });
      expect(closeFriend.statusCode).toBe(200);

      const closeFriends = await app().inject({
        method: 'GET',
        url: '/v1/social/stories/close-friends?limit=10',
        headers: fixture.auth(owner.accessToken),
      });
      expect(closeFriends.statusCode).toBe(200);
      expect(closeFriends.json()).toMatchObject({
        items: [{ profile: { username: 's10_friend' } }],
        nextCursor: null,
      });

      const created = await createStory(
        owner.accessToken,
        owner.user.id,
        'close_friends',
      );
      const storyId = created.story.id;

      const audience = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}/audience`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(audience.statusCode).toBe(200);
      expect(audience.json()).toMatchObject({
        storyId,
        audience: 'close_friends',
      });

      const friendRead = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}`,
        headers: fixture.auth(friend.accessToken),
      });
      const outsiderRead = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}`,
        headers: fixture.auth(outsider.accessToken),
      });
      expect(friendRead.statusCode).toBe(200);
      expect(outsiderRead.statusCode).toBe(404);

      const view = await app().inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/view`,
        headers: fixture.auth(friend.accessToken),
      });
      expect(view.statusCode).toBe(200);

      const viewers = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}/viewers?limit=10`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(viewers.statusCode).toBe(200);
      expect(viewers.json()).toMatchObject({
        items: [{ profile: { username: 's10_friend' } }],
        nextCursor: null,
      });

      const nonOwnerViewers = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}/viewers`,
        headers: fixture.auth(friend.accessToken),
      });
      expect(nonOwnerViewers.statusCode).toBe(404);

      const idempotencyKey = `story-reply-${randomUUID()}`;
      const firstReply = await app().inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/replies`,
        headers: fixture.auth(friend.accessToken),
        payload: { schemaVersion: 1, idempotencyKey, body: 'Strong set' },
      });
      const replayReply = await app().inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/replies`,
        headers: fixture.auth(friend.accessToken),
        payload: { schemaVersion: 1, idempotencyKey, body: 'Strong set' },
      });
      expect(firstReply.statusCode).toBe(200);
      expect(replayReply.statusCode).toBe(200);
      expect(replayReply.json()).toMatchObject({
        id: (firstReply.json() as { id: string }).id,
        storyId,
        body: 'Strong set',
      });

      const changedReplay = await app().inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/replies`,
        headers: fixture.auth(friend.accessToken),
        payload: { schemaVersion: 1, idempotencyKey, body: 'Different reply' },
      });
      expect(changedReplay.statusCode).toBe(409);

      const replies = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/${storyId}/replies?limit=10`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(replies.statusCode).toBe(200);
      expect(replies.json()).toMatchObject({
        items: [{ author: { username: 's10_friend' }, body: 'Strong set' }],
        nextCursor: null,
      });

      const selfReply = await app().inject({
        method: 'POST',
        url: `/v1/social/stories/${storyId}/replies`,
        headers: fixture.auth(owner.accessToken),
        payload: {
          schemaVersion: 1,
          idempotencyKey: `story-reply-${randomUUID()}`,
          body: 'self',
        },
      });
      expect(selfReply.statusCode).toBe(403);

      const { rows } = await fixture.pool.query<{ count: string }>(
        `select count(*)::text as count
       from social_story_replies where story_id = $1;`,
        [storyId],
      );
      expect(Number(rows[0]?.count)).toBe(1);
    },
  );

  it(
    'archives Stories, keeps Highlight PUT idempotent, and keeps push delivery disabled',
    async () => {
      const owner = await fixture.register('s10_archive_owner');
      const outsider = await fixture.register('s10_archive_outsider');
      await createProfile(owner.accessToken, 's10_archive_owner');
      await createProfile(outsider.accessToken, 's10_archive_outsider');

      const created = await createStory(
        owner.accessToken,
        owner.user.id,
        'following',
      );
      const storyId = created.story.id;
      await fixture.pool.query(
        `update social_stories
       set created_at = now() - interval '25 hours',
           expires_at = now() - interval '1 hour'
       where id = $1;`,
        [storyId],
      );

      const activeList = await app().inject({
        method: 'GET',
        url: '/v1/social/stories',
        headers: fixture.auth(owner.accessToken),
      });
      expect(activeList.statusCode).toBe(200);
      expect(activeList.json()).toMatchObject({ items: [] });

      const archive = await app().inject({
        method: 'GET',
        url: '/v1/social/stories/archive?limit=10',
        headers: fixture.auth(owner.accessToken),
      });
      expect(archive.statusCode).toBe(200);
      expect(archive.json()).toMatchObject({
        items: [{ id: storyId, audience: 'following' }],
        nextCursor: null,
      });

      const createHighlight = await app().inject({
        method: 'POST',
        url: '/v1/social/stories/highlights',
        headers: fixture.auth(owner.accessToken),
        payload: { schemaVersion: 1, title: 'Leg days' },
      });
      expect(createHighlight.statusCode).toBe(200);
      const highlight = createHighlight.json() as HighlightResponse;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const addItem = await app().inject({
          method: 'PUT',
          url: `/v1/social/stories/highlights/${highlight.id}/items/${storyId}`,
          headers: fixture.auth(owner.accessToken),
          payload: { schemaVersion: 1, position: 0 },
        });
        expect(addItem.statusCode).toBe(200);
      }

      const highlightDetail = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/highlights/${highlight.id}`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(highlightDetail.statusCode).toBe(200);
      expect(highlightDetail.json()).toMatchObject({
        highlight: { id: highlight.id, title: 'Leg days' },
        items: [{ position: 0, story: { id: storyId } }],
      });

      const outsiderHighlight = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/highlights/${highlight.id}`,
        headers: fixture.auth(outsider.accessToken),
      });
      expect(outsiderHighlight.statusCode).toBe(404);

      const initialPreference = await app().inject({
        method: 'GET',
        url: '/v1/social/stories/push-preference',
        headers: fixture.auth(owner.accessToken),
      });
      expect(initialPreference.statusCode).toBe(200);
      expect(initialPreference.json()).toMatchObject({
        requestedEnabled: false,
        deliveryProviderAvailable: false,
        effectiveEnabled: false,
        updatedAt: null,
      });

      const requestedPreference = await app().inject({
        method: 'PUT',
        url: '/v1/social/stories/push-preference',
        headers: fixture.auth(owner.accessToken),
        payload: { schemaVersion: 1, requestedEnabled: true },
      });
      expect(requestedPreference.statusCode).toBe(200);
      expect(requestedPreference.json()).toMatchObject({
        requestedEnabled: true,
        deliveryProviderAvailable: false,
        effectiveEnabled: false,
      });

      const deleteStory = await app().inject({
        method: 'DELETE',
        url: `/v1/social/stories/${storyId}`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(deleteStory.statusCode).toBe(200);

      const afterDelete = await app().inject({
        method: 'GET',
        url: `/v1/social/stories/highlights/${highlight.id}`,
        headers: fixture.auth(owner.accessToken),
      });
      expect(afterDelete.statusCode).toBe(200);
      expect(afterDelete.json()).toMatchObject({ items: [] });
    },
  );
});
