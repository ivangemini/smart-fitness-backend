import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DeterministicMemoryMediaDeliveryProvider } from '../src/modules/media-delivery/index.js';
import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import type { SocialMediaOwnerAssetDto } from '../src/modules/social-media/upload-contracts.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'managed-avatar-access-secret-0000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'managed-avatar-refresh-secret-000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

const buildVariant = (
  ownerId: string,
  assetId: string,
  name: SocialMediaVariantName,
  size: number,
) => {
  const contentHash = createHash('sha256')
    .update(`${ownerId}:${assetId}:${name}`)
    .digest('hex');
  return {
    width: size,
    height: size,
    mimeType: 'image/jpeg' as const,
    contentHash,
    url: `https://media.test.invalid/public/social-media/v1/${ownerId}/${assetId}/${name}/${contentHash}.jpg`,
  };
};

const buildAvatarDescriptor = (
  ownerId: string,
  assetId: string,
): SocialMediaPublicDescriptor => ({
  schemaVersion: 1,
  assetId,
  assetType: 'avatar',
  width: 512,
  height: 512,
  aspectRatio: 1,
  placeholder: { type: 'average_color', value: '#123456' },
  variants: {
    avatar_64: buildVariant(ownerId, assetId, 'avatar_64', 64),
    avatar_128: buildVariant(ownerId, assetId, 'avatar_128', 128),
    avatar_256: buildVariant(ownerId, assetId, 'avatar_256', 256),
    avatar_512: buildVariant(ownerId, assetId, 'avatar_512', 512),
  },
});

runTests('Social managed avatar profile binding', () => {
  const fixture = new SocialMediaUploadFixture(databaseUrl);
  const storage = new DeterministicMemoryObjectStorageProvider();
  const delivery = new DeterministicMemoryMediaDeliveryProvider();

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const createApplication = () => fixture.createApp(true, storage, delivery);

  const createProfile = async (
    application: ReturnType<typeof fixture.createApp>,
    accessToken: string,
    username: string,
  ) => {
    const response = await application.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(accessToken),
      payload: { username },
    });
    expect(response.statusCode).toBe(200);
  };

  const insertApprovedAvatar = async (
    userId: string,
    assetId = randomUUID(),
  ) => {
    const publicDescriptor = buildAvatarDescriptor(userId, assetId);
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
       values ($1, $2, 'avatar', 'approved', 6, $3, $4, 1, $5,
        'image/jpeg', 1024, 512, 512, 262144, $6,
        now() - interval '3 minutes', 1, 'social-image-v1', 1, 1,
        'allow', 1, 10, now() - interval '2 minutes', 1,
        now() - interval '90 seconds', now() - interval '60 seconds',
        $7::jsonb, now());`,
      [
        assetId,
        userId,
        `managed-avatar-${randomUUID()}`,
        createHash('sha256').update(assetId).digest('hex'),
        `private/moderation/v1/${userId}/${assetId}/${createHash('sha256')
          .update(`master:${assetId}`)
          .digest('hex')}.jpg`,
        createHash('sha256').update(`master:${assetId}`).digest('hex'),
        JSON.stringify(publicDescriptor),
      ],
    );
    return { assetId, publicDescriptor };
  };

  it('rejects arbitrary URLs and binds only an approved owned avatar', async () => {
    const application = createApplication();
    const owner = await fixture.register('managed_avatar_owner');
    const other = await fixture.register('managed_avatar_other');
    await createProfile(application, owner.accessToken, 'managed_owner');
    await createProfile(application, other.accessToken, 'managed_other');

    const arbitrary = await application.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: fixture.auth(owner.accessToken),
      payload: {
        username: 'managed_owner',
        avatarUrl: 'https://untrusted.example/avatar.jpg',
      },
    });
    expect(arbitrary.statusCode).toBe(400);

    const approved = await insertApprovedAvatar(owner.user.id);
    const crossOwner = await application.inject({
      method: 'PUT',
      url: '/v1/social/profile/avatar',
      headers: fixture.auth(other.accessToken),
      payload: {
        schemaVersion: 1,
        assetId: approved.assetId,
        expectedStateVersion: 6,
      },
    });
    expect(crossOwner.statusCode).toBe(404);
    expect(crossOwner.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_AVATAR_NOT_FOUND' },
    });

    const stale = await application.inject({
      method: 'PUT',
      url: '/v1/social/profile/avatar',
      headers: fixture.auth(owner.accessToken),
      payload: {
        schemaVersion: 1,
        assetId: approved.assetId,
        expectedStateVersion: 5,
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_AVATAR_STALE_STATE' },
    });

    const bound = await application.inject({
      method: 'PUT',
      url: '/v1/social/profile/avatar',
      headers: fixture.auth(owner.accessToken),
      payload: {
        schemaVersion: 1,
        assetId: approved.assetId,
        expectedStateVersion: 6,
      },
    });
    expect(bound.statusCode).toBe(200);
    expect(bound.json()).toMatchObject({
      profile: {
        username: 'managed_owner',
        avatarUrl: approved.publicDescriptor.variants.avatar_256?.url,
      },
      asset: {
        assetId: approved.assetId,
        assetType: 'avatar',
        state: 'approved',
      },
    });

    const current = await application.inject({
      method: 'GET',
      url: '/v1/social/profile/avatar',
      headers: fixture.auth(owner.accessToken),
    });
    expect(current.statusCode).toBe(200);
    expect(
      (current.json() as { asset: SocialMediaOwnerAssetDto }).asset,
    ).toMatchObject({
      assetId: approved.assetId,
      publicDescriptor: approved.publicDescriptor,
    });
  });

  it('retires a replaced avatar and clears a directly deleted binding', async () => {
    const application = createApplication();
    const owner = await fixture.register('managed_avatar_replace');
    await createProfile(application, owner.accessToken, 'managed_replace');
    const first = await insertApprovedAvatar(owner.user.id);
    const second = await insertApprovedAvatar(owner.user.id);

    for (const assetId of [first.assetId, second.assetId]) {
      const response = await application.inject({
        method: 'PUT',
        url: '/v1/social/profile/avatar',
        headers: fixture.auth(owner.accessToken),
        payload: { schemaVersion: 1, assetId, expectedStateVersion: 6 },
      });
      expect(response.statusCode).toBe(200);
    }

    const replaced = await fixture.pool.query<{
      state: string;
      state_reason_code: string | null;
    }>(
      `select state, state_reason_code
       from social_media_assets where id = $1;`,
      [first.assetId],
    );
    expect(replaced.rows[0]).toEqual({
      state: 'deleted',
      state_reason_code: 'user_deleted',
    });

    const deletion = await application.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${second.assetId}`,
      headers: fixture.auth(owner.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 6 },
    });
    expect(deletion.statusCode).toBe(200);
    expect(deletion.json()).toMatchObject({
      asset: { assetId: second.assetId, state: 'deleted' },
    });

    const profile = await application.inject({
      method: 'GET',
      url: '/v1/social/profile',
      headers: fixture.auth(owner.accessToken),
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json()).toMatchObject({
      profile: { avatarUrl: null },
    });

    const current = await application.inject({
      method: 'GET',
      url: '/v1/social/profile/avatar',
      headers: fixture.auth(owner.accessToken),
    });
    expect(current.json()).toEqual({ asset: null });
  });
});
