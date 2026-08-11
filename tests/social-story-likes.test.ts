import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-complete-projection.js';
import { DataAccessExportSocialCompleteRepository } from '../src/repositories/data-access-export-social-complete-repository.js';
import { createSocialStoryService } from '../src/services/social-story/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'story-like-access-secret-00000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'story-like-refresh-secret-000000000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

type StoryFixture = { storyId: string; assetId: string };

runTests('private Story Likes', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_likes_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const app = () => fixture.authApp;

  const createProfile = async (
    accessToken: string,
    username: string,
  ): Promise<void> => {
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
        request_hash, public_descriptor, approved_at)
       values ($1, $2, 'story_image', 'approved', 6, $3, $4, '{}'::jsonb, now());`,
      [
        assetId,
        ownerUserId,
        `story-like-media-${randomUUID()}`,
        'a'.repeat(64),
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
        `story-like-${randomUUID()}`,
        createdAt,
        expiresAt,
      ],
    );
    return { storyId, assetId };
  };

  const getLike = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/like`,
      headers: fixture.auth(accessToken),
    });

  const putLike = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'PUT',
      url: `/v1/social/stories/${storyId}/like`,
      headers: fixture.auth(accessToken),
    });

  const deleteLike = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'DELETE',
      url: `/v1/social/stories/${storyId}/like`,
      headers: fixture.auth(accessToken),
    });

  const getSummary = (accessToken: string, storyId: string) =>
    app().inject({
      method: 'GET',
      url: `/v1/social/stories/${storyId}/like-summary`,
      headers: fixture.auth(accessToken),
    });

  it('keeps Like/Unlike idempotent and exposes only viewer state or owner aggregate', async () => {
    const owner = await registerProfile('story_like_owner');
    const viewer = await registerProfile('story_like_viewer');
    const outsider = await registerProfile('story_like_outsider');
    await follow(viewer.accessToken, 'story_like_owner');
    const story = await insertStory(owner.user.id);

    expect((await getLike(viewer.accessToken, story.storyId)).json()).toEqual({
      schemaVersion: 1,
      storyId: story.storyId,
      liked: false,
    });

    const first = await putLike(viewer.accessToken, story.storyId);
    const replay = await putLike(viewer.accessToken, story.storyId);
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual({
      schemaVersion: 1,
      storyId: story.storyId,
      liked: true,
    });

    const summary = await getSummary(owner.accessToken, story.storyId);
    expect(summary.statusCode).toBe(200);
    expect(summary.json()).toEqual({
      schemaVersion: 1,
      storyId: story.storyId,
      likeCount: 1,
    });
    expect((await getSummary(viewer.accessToken, story.storyId)).statusCode).toBe(404);
    expect((await getLike(outsider.accessToken, story.storyId)).statusCode).toBe(404);
    expect((await putLike(outsider.accessToken, story.storyId)).statusCode).toBe(404);

    const removed = await deleteLike(viewer.accessToken, story.storyId);
    const removedReplay = await deleteLike(viewer.accessToken, story.storyId);
    expect(removed.statusCode).toBe(200);
    expect(removedReplay.statusCode).toBe(200);
    expect(removedReplay.json()).toMatchObject({ liked: false });

    const counts = await fixture.pool.query<{ likes: string; notifications: string }>(
      `select
        (select count(*) from social_story_likes)::text as likes,
        (select count(*) from social_notifications)::text as notifications;`,
    );
    expect(counts.rows[0]).toEqual({ likes: '0', notifications: '0' });
  });

  it('rejects self-like mutations and clears Likes when users block each other', async () => {
    const owner = await registerProfile('story_like_block_owner');
    const viewer = await registerProfile('story_like_block_viewer');
    await follow(viewer.accessToken, 'story_like_block_owner');
    const story = await insertStory(owner.user.id);

    for (const mutate of [putLike, deleteLike]) {
      const response = await mutate(owner.accessToken, story.storyId);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        error: { code: 'SOCIAL_STORY_SELF_LIKE_NOT_ALLOWED' },
      });
    }

    expect((await putLike(viewer.accessToken, story.storyId)).statusCode).toBe(200);
    const block = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/story_like_block_viewer/block',
      headers: fixture.auth(owner.accessToken),
    });
    expect(block.statusCode).toBe(200);

    const rows = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_story_likes where story_id = $1;',
      [story.storyId],
    );
    expect(rows.rows[0]?.count).toBe('0');
    expect((await getLike(viewer.accessToken, story.storyId)).statusCode).toBe(404);
    expect((await getSummary(owner.accessToken, story.storyId)).json()).toMatchObject({
      likeCount: 0,
    });
  });

  it('clears Likes on owner deletion, expiry cleanup and account cascade', async () => {
    const owner = await registerProfile('story_like_lifecycle_owner');
    const viewer = await registerProfile('story_like_lifecycle_viewer');
    await follow(viewer.accessToken, 'story_like_lifecycle_owner');

    const deletedStory = await insertStory(owner.user.id);
    expect((await putLike(viewer.accessToken, deletedStory.storyId)).statusCode).toBe(200);
    const deleted = await app().inject({
      method: 'DELETE',
      url: `/v1/social/stories/${deletedStory.storyId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(deleted.statusCode).toBe(200);

    const expiredStory = await insertStory(owner.user.id, { expired: true });
    await fixture.pool.query(
      `insert into social_story_likes (id, story_id, user_id)
       values ($1, $2, $3);`,
      [randomUUID(), expiredStory.storyId, viewer.user.id],
    );
    expect(await createSocialStoryService(fixture.db).expireDue()).toBeGreaterThan(0);

    const cascadeStory = await insertStory(owner.user.id);
    expect((await putLike(viewer.accessToken, cascadeStory.storyId)).statusCode).toBe(200);
    await fixture.pool.query('delete from users where id = $1;', [viewer.user.id]);

    const counts = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_story_likes;',
    );
    expect(counts.rows[0]?.count).toBe('0');
  });

  it('exports only the requester own readable Like timestamp without target identities', async () => {
    const owner = await registerProfile('story_like_export_owner');
    const viewer = await registerProfile('story_like_export_viewer');
    await follow(viewer.accessToken, 'story_like_export_owner');
    const story = await insertStory(owner.user.id);

    expect((await putLike(viewer.accessToken, story.storyId)).statusCode).toBe(200);
    const records = await new DataAccessExportSocialCompleteRepository(
      fixture.db.db,
    ).loadForUser(viewer.user.id);
    expect(records).not.toBeNull();
    if (!records) return;
    expect(records.authoredStoryLikes).toHaveLength(1);

    const serialized = JSON.stringify(projectDataAccessExportSocial(records));
    expect(serialized).toContain('authoredStoryLikes');
    for (const forbidden of [viewer.user.id, owner.user.id, story.storyId, story.assetId]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
