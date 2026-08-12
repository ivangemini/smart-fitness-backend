import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('Story Close Friends authority', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_close_friends_authority_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const createProfile = async (
    accessToken: string,
    username: string,
  ): Promise<void> => {
    const response = await fixture.authApp.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(accessToken),
      payload: { username, displayName: username },
    });
    expect(response.statusCode).toBe(200);
  };

  it('binds membership to an authoritative follow edge and replays stored metadata', async () => {
    const owner = await fixture.register('close_owner');
    const member = await fixture.register('close_member');
    await createProfile(owner.accessToken, 'close_owner');
    await createProfile(member.accessToken, 'close_member');

    const follow = await fixture.authApp.inject({
      method: 'POST',
      url: '/v1/social/profiles/close_owner/follow',
      headers: fixture.auth(member.accessToken),
    });
    expect(follow.statusCode).toBe(200);

    const first = await fixture.authApp.inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/close_member',
      headers: fixture.auth(owner.accessToken),
    });
    expect(first.statusCode).toBe(200);

    const storedCreatedAt = new Date('2026-01-01T00:00:00.000Z');
    await fixture.pool.query(
      `update social_story_close_friends
       set created_at = $3
       where owner_user_id = $1 and member_user_id = $2;`,
      [owner.user.id, member.user.id, storedCreatedAt],
    );

    const replay = await fixture.authApp.inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/close_member',
      headers: fixture.auth(owner.accessToken),
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      addedAt: storedCreatedAt.toISOString(),
    });

    const unfollow = await fixture.authApp.inject({
      method: 'DELETE',
      url: '/v1/social/profiles/close_owner/follow',
      headers: fixture.auth(member.accessToken),
    });
    expect(unfollow.statusCode).toBe(200);

    const { rows } = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_story_close_friends
       where owner_user_id = $1 and member_user_id = $2;`,
      [owner.user.id, member.user.id],
    );
    expect(Number(rows[0]?.count)).toBe(0);

    await expect(
      fixture.pool.query(
        `insert into social_story_close_friends
         (owner_user_id, member_user_id)
         values ($1, $2);`,
        [owner.user.id, member.user.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
