import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createPushDeviceRegistrationStore } from '../src/modules/push-delivery/registration-store.js';
import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import { PushDeliveryOutboxRepository } from '../src/repositories/push-delivery-outbox-repository.js';
import { createSocialStoryService } from '../src/services/social-story/social-story-service.js';
import { createSocialStoryArchiveService } from '../src/services/social-story-expansion/social-story-archive-service.js';
import { createSocialStoryReplyService } from '../src/services/social-story-expansion/social-story-reply-service.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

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
  };
};

type OutboxRow = {
  id: string;
  idempotency_key: string;
  status: string;
  claim_token: string | null;
  claim_lease_expires_at: Date | null;
  last_error_code: string | null;
};

runDbTests('Story push source-removal PostgreSQL lifecycle', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_push_source_removal_test',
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

  const createStory = async (accessToken: string, userId: string) => {
    const media = await insertApprovedStoryMedia(userId);
    const response = await app().inject({
      method: 'POST',
      url: '/v1/social/stories',
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        idempotencyKey: `story-${randomUUID()}`,
        audience: 'following',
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

  const prepareClaimedStoryPush = async (prefix: string) => {
    const owner = await fixture.register(`${prefix}_owner`);
    const follower = await fixture.register(`${prefix}_follower`);
    const ownerUsername = `${prefix}_owner`;
    const followerUsername = `${prefix}_follower`;
    await createProfile(owner.accessToken, ownerUsername);
    await createProfile(follower.accessToken, followerUsername);

    const follow = await app().inject({
      method: 'POST',
      url: `/v1/social/profiles/${ownerUsername}/follow`,
      headers: fixture.auth(follower.accessToken),
    });
    expect(follow.statusCode).toBe(200);

    const created = await createStory(owner.accessToken, owner.user.id);
    const storyId = created.story.id;
    const now = new Date();

    await createSocialStoryArchiveService(fixture.db, {
      deliveryProviderAvailable: true,
      now: () => now,
    }).setPushPreference(owner.user.id, true);

    const deviceId = `story-push-${randomUUID()}`;
    await createPushDeviceRegistrationStore(fixture.db).upsert({
      userId: owner.user.id,
      deviceId,
      platform: 'ios',
      provider: 'apns',
      token: `story-push-token-${randomUUID()}`,
    });

    const reply = await createSocialStoryReplyService(fixture.db, {
      deliveryProviderAvailable: true,
      now: () => new Date(now.getTime() + 1_000),
    }).create(follower.user.id, storyId, {
      idempotencyKey: `reply-${randomUUID()}`,
      body: 'Lifecycle regression',
    });

    const queued = await fixture.pool.query<OutboxRow>(
      `select id, idempotency_key, status, claim_token,
              claim_lease_expires_at, last_error_code
       from push_delivery_outbox
       where user_id = $1;`,
      [owner.user.id],
    );
    expect(queued.rows).toHaveLength(1);
    expect(queued.rows[0]).toMatchObject({ status: 'pending' });

    const job = queued.rows[0]!;
    const claimToken = randomUUID();
    const claimedAt = new Date(now.getTime() + 2_000);
    const outbox = new PushDeliveryOutboxRepository(fixture.db);
    expect(
      await outbox.claim({
        jobId: job.id,
        claimToken,
        now: claimedAt,
        leaseExpiresAt: new Date(claimedAt.getTime() + 60_000),
      }),
    ).not.toBeNull();

    return {
      owner,
      storyId,
      replyId: reply.id,
      job,
      claimToken,
      claimedAt,
      outbox,
    };
  };

  const expectSourceRemoved = async (
    jobId: string,
    ownerUserId: string,
    storyId: string,
  ) => {
    const row = await fixture.pool.query<OutboxRow>(
      `select id, idempotency_key, status, claim_token,
              claim_lease_expires_at, last_error_code
       from push_delivery_outbox
       where id = $1;`,
      [jobId],
    );
    expect(row.rows[0]).toMatchObject({
      status: 'terminal',
      claim_token: null,
      claim_lease_expires_at: null,
      last_error_code: 'source_removed',
    });

    const notifications = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_notifications
       where user_id = $1 and story_id = $2;`,
      [ownerUserId, storyId],
    );
    expect(notifications.rows[0]?.count).toBe('0');
  };

  it('terminalizes an already-claimed delivery when its Story is deleted', async () => {
    const prepared = await prepareClaimedStoryPush('push_delete');
    const deletedAt = new Date(prepared.claimedAt.getTime() + 1_000);

    await createSocialStoryService(fixture.db, {
      now: () => deletedAt,
    }).deleteOwn(prepared.owner.user.id, prepared.storyId);

    await expectSourceRemoved(
      prepared.job.id,
      prepared.owner.user.id,
      prepared.storyId,
    );
    expect(
      await prepared.outbox.markDelivered({
        jobId: prepared.job.id,
        claimToken: prepared.claimToken,
        now: new Date(deletedAt.getTime() + 1_000),
      }),
    ).toBe(false);
  });

  it('terminalizes an already-claimed delivery when its Story expires', async () => {
    const prepared = await prepareClaimedStoryPush('push_expire');
    const expiredAt = new Date(prepared.claimedAt.getTime() + 2_000);
    await fixture.pool.query(
      `update social_stories
       set created_at = $2,
           expires_at = $3
       where id = $1;`,
      [
        prepared.storyId,
        new Date(expiredAt.getTime() - 25 * 60 * 60 * 1_000),
        new Date(expiredAt.getTime() - 1_000),
      ],
    );

    expect(
      await createSocialStoryService(fixture.db, {
        now: () => expiredAt,
      }).expireDue(25),
    ).toBe(1);

    await expectSourceRemoved(
      prepared.job.id,
      prepared.owner.user.id,
      prepared.storyId,
    );
    expect(
      await prepared.outbox.markRetryable({
        jobId: prepared.job.id,
        claimToken: prepared.claimToken,
        errorCode: 'provider_timeout',
        nextAttemptAt: new Date(expiredAt.getTime() + 30_000),
        now: new Date(expiredAt.getTime() + 1_000),
      }),
    ).toBe(false);
  });
});
