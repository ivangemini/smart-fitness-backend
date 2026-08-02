import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type {
  SocialMediaPublicDescriptor,
  SocialMediaVariantName,
} from '../src/modules/social-media/contracts.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'workout-media-access-secret-0000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'workout-media-refresh-secret-000000000000001';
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

const buildPostDescriptor = (assetId: string): SocialMediaPublicDescriptor => ({
  schemaVersion: 1,
  assetId,
  assetType: 'workout_post_image',
  width: 1440,
  height: 1080,
  aspectRatio: 4 / 3,
  placeholder: { type: 'average_color', value: '#345678' },
  variants: {
    post_320: buildVariant(assetId, 'post_320', 320, 240),
    post_640: buildVariant(assetId, 'post_640', 640, 480),
    post_1080: buildVariant(assetId, 'post_1080', 1080, 810),
    post_1440: buildVariant(assetId, 'post_1440', 1440, 1080),
  },
});

const buildAvatarDescriptor = (
  assetId: string,
): SocialMediaPublicDescriptor => ({
  schemaVersion: 1,
  assetId,
  assetType: 'avatar',
  width: 512,
  height: 512,
  aspectRatio: 1,
  placeholder: { type: 'average_color', value: '#234567' },
  variants: {
    avatar_64: buildVariant(assetId, 'avatar_64', 64, 64),
    avatar_128: buildVariant(assetId, 'avatar_128', 128, 128),
    avatar_256: buildVariant(assetId, 'avatar_256', 256, 256),
    avatar_512: buildVariant(assetId, 'avatar_512', 512, 512),
  },
});

runTests('Social workout post managed media', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_workout_post_media_test',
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

  const createWorkout = async (userId: string): Promise<string> => {
    const sessionId = randomUUID();
    const exerciseId = randomUUID();
    await fixture.pool.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status,
        session_data, revision, updated_by)
       values ($1, $2, now() - interval '45 minutes', now(), 45,
        'completed', '{"workoutTitle":"Media workout"}'::jsonb, 3, $2);`,
      [sessionId, userId],
    );
    await fixture.pool.query(
      `insert into workout_session_exercises
       (id, user_id, workout_session_id, exercise_id, exercise_name,
        exercise_order)
       values ($1, $2, $3, 'bench-press', 'Bench Press', 0);`,
      [exerciseId, userId, sessionId],
    );
    await fixture.pool.query(
      `insert into workout_sets
       (id, user_id, workout_session_id, workout_session_exercise_id,
        exercise_id, exercise_name, set_order, weight, reps, completed)
       values ($1, $2, $3, $4, 'bench-press', 'Bench Press', 0, 80, 8, true);`,
      [randomUUID(), userId, sessionId, exerciseId],
    );
    return sessionId;
  };

  const insertMedia = async (
    userId: string,
    input: {
      assetType?: 'avatar' | 'workout_post_image';
      state?: 'approved' | 'processing' | 'review_required' | 'rejected';
      stateVersion?: number;
    } = {},
  ) => {
    const assetId = randomUUID();
    const assetType = input.assetType ?? 'workout_post_image';
    const state = input.state ?? 'approved';
    const stateVersion = input.stateVersion ?? 6;
    const descriptor =
      state === 'approved'
        ? assetType === 'avatar'
          ? buildAvatarDescriptor(assetId)
          : buildPostDescriptor(assetId)
        : null;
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
       values ($1, $2, $3, $4, $5, $6, $7, 1, $8, 'image/jpeg', 2048,
        1440, 1080, 1555200, $9, now() - interval '3 minutes', 1,
        'social-image-v1', 1, 1, 'allow', 1, 10,
        now() - interval '2 minutes', $10, $11, $12, $13::jsonb, $14);`,
      [
        assetId,
        userId,
        assetType,
        state,
        stateVersion,
        `workout-media-${randomUUID()}`,
        createHash('sha256').update(assetId).digest('hex'),
        `private/moderation/v1/${userId}/${assetId}/${createHash('sha256')
          .update(`master:${assetId}`)
          .digest('hex')}.jpg`,
        createHash('sha256').update(`master:${assetId}`).digest('hex'),
        descriptor ? 1 : null,
        descriptor ? new Date(Date.now() - 90_000) : null,
        descriptor ? new Date(Date.now() - 60_000) : null,
        descriptor ? JSON.stringify(descriptor) : null,
        descriptor ? new Date() : null,
      ],
    );
    return { assetId, descriptor, stateVersion };
  };

  const createPost = async (
    app: ReturnType<typeof fixture.createApp>,
    accessToken: string,
    workoutId: string,
    image: { assetId: string; expectedStateVersion: number } | undefined,
    idempotencyKey = `post-${randomUUID()}`,
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/social/workout-posts',
      headers: fixture.auth(accessToken),
      payload: {
        sourceWorkoutSessionId: workoutId,
        caption: 'Managed image workout',
        idempotencyKey,
        share: {
          title: true,
          duration: true,
          exercises: true,
          sets: true,
          load: false,
          repetitions: true,
          rpe: false,
          volume: false,
        },
        ...(image
          ? {
              image: {
                schemaVersion: 1,
                assetId: image.assetId,
                expectedStateVersion: image.expectedStateVersion,
              },
            }
          : {}),
      },
    });

  it('publishes one approved owned descriptor and replays idempotently', async () => {
    const app = application();
    const owner = await fixture.register('workout_media_owner');
    await createProfile(app, owner.accessToken, 'workout_media_owner');
    const workoutId = await createWorkout(owner.user.id);
    const approved = await insertMedia(owner.user.id);
    const idempotencyKey = `post-${randomUUID()}`;

    const first = await createPost(
      app,
      owner.accessToken,
      workoutId,
      {
        assetId: approved.assetId,
        expectedStateVersion: approved.stateVersion,
      },
      idempotencyKey,
    );
    const replay = await createPost(
      app,
      owner.accessToken,
      workoutId,
      {
        assetId: approved.assetId,
        expectedStateVersion: approved.stateVersion,
      },
      idempotencyKey,
    );
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      post: {
        schemaVersion: 2,
        image: approved.descriptor,
      },
    });
    expect((replay.json() as { post: { id: string } }).post.id).toBe(
      (first.json() as { post: { id: string } }).post.id,
    );

    const serialized = JSON.stringify(first.json());
    expect(serialized).not.toContain(owner.user.id);
    expect(serialized).not.toContain(idempotencyKey);
    expect(serialized).not.toContain('private/moderation');

    const conflictingAsset = await insertMedia(owner.user.id);
    const conflict = await createPost(
      app,
      owner.accessToken,
      workoutId,
      {
        assetId: conflictingAsset.assetId,
        expectedStateVersion: conflictingAsset.stateVersion,
      },
      idempotencyKey,
    );
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE' },
    });
  });

  it('rejects cross-owner, wrong-type, stale and non-approved assets', async () => {
    const app = application();
    const owner = await fixture.register('workout_media_rules');
    const other = await fixture.register('workout_media_other');
    await createProfile(app, owner.accessToken, 'workout_media_rules');
    await createProfile(app, other.accessToken, 'workout_media_other');
    const workoutId = await createWorkout(owner.user.id);

    const crossOwner = await insertMedia(other.user.id);
    const crossResponse = await createPost(app, owner.accessToken, workoutId, {
      assetId: crossOwner.assetId,
      expectedStateVersion: crossOwner.stateVersion,
    });
    expect(crossResponse.statusCode).toBe(404);
    expect(crossResponse.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_MEDIA_NOT_FOUND' },
    });

    const avatar = await insertMedia(owner.user.id, { assetType: 'avatar' });
    const wrongType = await createPost(app, owner.accessToken, workoutId, {
      assetId: avatar.assetId,
      expectedStateVersion: avatar.stateVersion,
    });
    expect(wrongType.statusCode).toBe(409);
    expect(wrongType.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_MEDIA_INVALID_TYPE' },
    });

    const pendingAssetId = randomUUID();
    await fixture.pool.query(
      `insert into social_media_assets
     (id, user_id, asset_type, state, state_version, idempotency_key,
      request_hash)
     values ($1, $2, 'workout_post_image', 'upload_pending', 1, $3, $4);`,
      [
        pendingAssetId,
        owner.user.id,
        `workout-pending-${randomUUID()}`,
        createHash('sha256').update(pendingAssetId).digest('hex'),
      ],
    );
    const nonApproved = await createPost(app, owner.accessToken, workoutId, {
      assetId: pendingAssetId,
      expectedStateVersion: 1,
    });
    expect(nonApproved.statusCode).toBe(409);
    expect(nonApproved.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_MEDIA_NOT_APPROVED' },
    });

    const approved = await insertMedia(owner.user.id);
    const stale = await createPost(app, owner.accessToken, workoutId, {
      assetId: approved.assetId,
      expectedStateVersion: approved.stateVersion - 1,
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_MEDIA_STALE_STATE' },
    });
  });

  it('prevents reuse and omits an asset that later becomes non-public', async () => {
    const app = application();
    const owner = await fixture.register('workout_media_reuse');
    await createProfile(app, owner.accessToken, 'workout_media_reuse');
    const firstWorkout = await createWorkout(owner.user.id);
    const secondWorkout = await createWorkout(owner.user.id);
    const approved = await insertMedia(owner.user.id);

    const created = await createPost(app, owner.accessToken, firstWorkout, {
      assetId: approved.assetId,
      expectedStateVersion: approved.stateVersion,
    });
    expect(created.statusCode).toBe(200);
    const reused = await createPost(app, owner.accessToken, secondWorkout, {
      assetId: approved.assetId,
      expectedStateVersion: approved.stateVersion,
    });
    expect(reused.statusCode).toBe(409);
    expect(reused.json()).toMatchObject({
      error: { code: 'SOCIAL_WORKOUT_POST_MEDIA_ALREADY_ATTACHED' },
    });

    await fixture.pool.query(
      `update social_media_assets
       set state = 'deleted', state_version = state_version + 1,
           state_reason_code = 'user_deleted', public_descriptor = null,
           deleted_at = now(), updated_at = now(), last_transition_at = now()
       where id = $1;`,
      [approved.assetId],
    );
    const postId = (created.json() as { post: { id: string } }).post.id;
    const loaded = await app.inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.json()).toMatchObject({
      post: { schemaVersion: 2, image: null },
    });
  });

  it('deletes attached media before soft-deleting the post', async () => {
    const app = application();
    const owner = await fixture.register('workout_media_delete');
    await createProfile(app, owner.accessToken, 'workout_media_delete');
    const workoutId = await createWorkout(owner.user.id);
    const approved = await insertMedia(owner.user.id);
    const created = await createPost(app, owner.accessToken, workoutId, {
      assetId: approved.assetId,
      expectedStateVersion: approved.stateVersion,
    });
    expect(created.statusCode).toBe(200);
    const postId = (created.json() as { post: { id: string } }).post.id;

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/social/workout-posts/${postId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(deleted.statusCode).toBe(200);

    const media = await fixture.pool.query<{
      state: string;
      state_version: number;
      public_descriptor: unknown;
      deleted_at: Date | null;
    }>(
      `select state, state_version, public_descriptor, deleted_at
       from social_media_assets where id = $1;`,
      [approved.assetId],
    );
    expect(media.rows[0]).toMatchObject({
      state: 'deleted',
      state_version: approved.stateVersion + 1,
      public_descriptor: null,
    });
    expect(media.rows[0]?.deleted_at).toBeInstanceOf(Date);

    const loaded = await app.inject({
      method: 'GET',
      url: `/v1/social/workout-posts/${postId}`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(loaded.statusCode).toBe(404);
  });
});
