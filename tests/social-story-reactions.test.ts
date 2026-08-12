import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-complete-projection.js';
import { DataAccessExportSocialCompleteRepository } from '../src/repositories/data-access-export-social-complete-repository.js';
import { createSocialStoryService } from '../src/services/social-story/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'story-reaction-access-secret-0000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'story-reaction-refresh-secret-000000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

type StoryFixture = { storyId: string; assetId: string };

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

runTests('bounded Story Reactions', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_reactions_test',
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
      payload: { username, displayName: username, visibility: 'public' },
    });
    expect(response.statusCode).toBe(200);
  };

  const registerProfile = async (username: string) => {
    const user = await fixture.register(username);
    await createProfile(user.accessToken, username);
    return user;
  };

  const follow = async (accessToken: string, username: string) => {
    const response = await app().inject({
      method: 'POST',
      url: `/v1/social/profiles/${username}/follow`,
      headers: fixture.auth(accessToken),
    });
    expect(response.statusCode).toBe(200);
  };

  const insertStory = async (
    ownerUserId: string,
    input: { expired?: boolean } = {},
  ): Promise<StoryFixture> => {
    const assetId = randomUUID();
    const storyId = randomUUID();
    const descriptor = buildStoryDescriptor(assetId);
    const normalizedHash = createHash('sha256')
      .update(`master:${assetId}`)
      .digest('hex');
    const now = new Date();
    const createdAt = input.expired
      ? new Date(now.getTime() - 25 * 60 * 60 * 1000)
      : new Date(now.getTime() - 60_000);
    const expiresAt = input.expired
      ? new Date(now.getTime() - 60 * 60 * 1000)
      : new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);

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
       values ($1, $2, 'story_image', 'approved', 6, $3, $4, 1, $5,
        'image/jpeg', 2048, 1080, 1920, 2073600, $6,
        now() - interval '3 minutes', 1, 'social-image-v1', 1, 1,
        'allow', 1, 10, now() - interval '2 minutes', 1,
        now() - interval '90 seconds', now() - interval '60 seconds',
        $7::jsonb, now());`,
      [
        assetId,
        ownerUserId,
        `story-reaction-media-${randomUUID()}`,
        createHash('sha256').update(assetId).digest('hex'),
        `private/moderation/v1/${ownerUserId}/${assetId}/${normalizedHash}.jpg`,
        normalizedHash,
        JSON.stringify(descriptor),
      ],
    );
    await fixture.pool.query(
      `insert into social_stories
       (id, user_id, media_asset_id, idempotency_key, created_at, expires_at)
       values ($1, $2, $3, $4, $5, $6);`,
      [
        storyId,
        ownerUserId,
        assetId,
        `story-reaction-${randomUUID()}`,
        createdAt,
        expiresAt,
      ],
    );
    return { storyId, assetId };
  };

  const getReaction = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/reaction`,
      headers: fixture.auth(accessToken),
    });

  const putReaction = (
    accessToken: string,
    storyId: string,
    reaction: string,
  ) =>
    app().inject({
      method: 'PUT',
      url: `/v1/social/stories/${storyId}/reaction`,
      headers: fixture.auth(accessToken),
      payload: { reaction },
    });

  const clearReaction = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'DELETE',
      url: `/v1/social/stories/${storyId}/reaction`,
      headers: fixture.auth(accessToken),
    });

  const getSummary = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/reaction-summary`,
      headers: fixture.auth(accessToken),
    });

  it('sets, replaces and clears one strict reaction with bounded notifications and without Like coupling', async () => {
    const owner = await registerProfile('story_reaction_owner');
    const viewer = await registerProfile('story_reaction_viewer');
    await follow(viewer.accessToken, 'story_reaction_owner');
    const story = await insertStory(owner.user.id);

    expect(
      (await getReaction(viewer.accessToken, story.storyId)).json(),
    ).toEqual({
      schemaVersion: 1,
      storyId: story.storyId,
      reaction: null,
    });
    expect(
      (await putReaction(viewer.accessToken, story.storyId, 'love')).json(),
    ).toMatchObject({ reaction: 'love' });
    expect(
      (await putReaction(viewer.accessToken, story.storyId, 'love')).json(),
    ).toMatchObject({ reaction: 'love' });
    expect(
      (await putReaction(viewer.accessToken, story.storyId, 'fire')).json(),
    ).toMatchObject({ reaction: 'fire' });

    const like = await app().inject({
      method: 'PUT',
      url: `/v1/social/stories/${story.storyId}/like`,
      headers: fixture.auth(viewer.accessToken),
    });
    expect(like.statusCode).toBe(200);

    expect((await getSummary(owner.accessToken, story.storyId)).json()).toEqual(
      {
        schemaVersion: 1,
        storyId: story.storyId,
        counts: { love: 0, fire: 1, strong: 0, clap: 0 },
        totalCount: 1,
      },
    );
    expect(
      (await putReaction(viewer.accessToken, story.storyId, 'unknown'))
        .statusCode,
    ).toBe(400);

    const counts = await fixture.pool.query<{
      reactions: string;
      likes: string;
      notifications: string;
    }>(`select
      (select count(*) from social_story_reactions)::text as reactions,
      (select count(*) from social_story_likes)::text as likes,
      (select count(*) from social_notifications)::text as notifications;`);
    expect(counts.rows[0]).toEqual({
      reactions: '1',
      likes: '1',
      notifications: '2',
    });

    expect(
      (await clearReaction(viewer.accessToken, story.storyId)).json(),
    ).toMatchObject({ reaction: null });
    expect(
      (await clearReaction(viewer.accessToken, story.storyId)).json(),
    ).toMatchObject({ reaction: null });
  });

  it('preserves Story visibility and owner privacy boundaries', async () => {
    const owner = await registerProfile('story_reaction_private_owner');
    const viewer = await registerProfile('story_reaction_private_viewer');
    const outsider = await registerProfile('story_reaction_private_out');
    await follow(viewer.accessToken, 'story_reaction_private_owner');
    const story = await insertStory(owner.user.id);

    const self = await putReaction(owner.accessToken, story.storyId, 'clap');
    expect(self.statusCode).toBe(400);
    expect(self.json()).toMatchObject({
      error: { code: 'SOCIAL_STORY_SELF_REACTION_NOT_ALLOWED' },
    });
    expect(
      (await getReaction(outsider.accessToken, story.storyId)).statusCode,
    ).toBe(404);
    expect(
      (await putReaction(outsider.accessToken, story.storyId, 'love'))
        .statusCode,
    ).toBe(404);
    expect(
      (await getSummary(viewer.accessToken, story.storyId)).statusCode,
    ).toBe(404);
  });

  it('clears reactions on block, Story deletion, expiry and account cascade', async () => {
    const owner = await registerProfile('story_reaction_lifecycle_owner');
    const viewer = await registerProfile('story_reaction_lifecycle_view');
    await follow(viewer.accessToken, 'story_reaction_lifecycle_owner');

    const blockedStory = await insertStory(owner.user.id);
    expect(
      (await putReaction(viewer.accessToken, blockedStory.storyId, 'strong'))
        .statusCode,
    ).toBe(200);
    const block = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/story_reaction_lifecycle_view/block',
      headers: fixture.auth(owner.accessToken),
    });
    expect(block.statusCode).toBe(200);

    const blockedRows = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_story_reactions;',
    );
    expect(blockedRows.rows[0]?.count).toBe('0');

    await app().inject({
      method: 'DELETE',
      url: '/v1/social/profiles/story_reaction_lifecycle_view/block',
      headers: fixture.auth(owner.accessToken),
    });
    await follow(viewer.accessToken, 'story_reaction_lifecycle_owner');

    const deletedStory = await insertStory(owner.user.id);
    await putReaction(viewer.accessToken, deletedStory.storyId, 'love');
    expect(
      (
        await app().inject({
          method: 'DELETE',
          url: `/v1/social/stories/${deletedStory.storyId}`,
          headers: fixture.auth(owner.accessToken),
        })
      ).statusCode,
    ).toBe(200);

    const expiredStory = await insertStory(owner.user.id, { expired: true });
    await fixture.pool.query(
      `insert into social_story_reactions
       (id, story_id, user_id, reaction) values ($1, $2, $3, 'fire');`,
      [randomUUID(), expiredStory.storyId, viewer.user.id],
    );
    expect(
      await createSocialStoryService(fixture.db).expireDue(),
    ).toBeGreaterThan(0);

    const cascadeStory = await insertStory(owner.user.id);
    await putReaction(viewer.accessToken, cascadeStory.storyId, 'clap');
    await fixture.pool.query('delete from users where id = $1;', [
      viewer.user.id,
    ]);

    const remaining = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_story_reactions;',
    );
    expect(remaining.rows[0]?.count).toBe('0');
  });

  it('exports only the requester own readable reaction without target identities', async () => {
    const owner = await registerProfile('story_reaction_export_owner');
    const viewer = await registerProfile('story_reaction_export_viewer');
    await follow(viewer.accessToken, 'story_reaction_export_owner');
    const story = await insertStory(owner.user.id);
    await putReaction(viewer.accessToken, story.storyId, 'strong');

    const records = await new DataAccessExportSocialCompleteRepository(
      fixture.db,
    ).loadForUser(viewer.user.id);
    expect(records).not.toBeNull();
    if (!records) return;
    expect(records.authoredStoryReactions).toHaveLength(1);
    expect(records.authoredStoryReactions[0]?.reaction).toBe('strong');

    const serialized = JSON.stringify(projectDataAccessExportSocial(records));
    expect(serialized).toContain('authoredStoryReactions');
    expect(serialized).toContain('strong');
    for (const forbidden of [
      viewer.user.id,
      owner.user.id,
      story.storyId,
      story.assetId,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
