import { randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import type {
  SignedPrivateUploadDto,
  SocialMediaOwnerAssetDto,
} from '../src/modules/social-media/upload-contracts.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'media-upload-access-secret-000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'media-upload-refresh-secret-00000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

type CreateUploadResponse = {
  asset: SocialMediaOwnerAssetDto;
  upload: SignedPrivateUploadDto;
};

type AssetResponse = { asset: SocialMediaOwnerAssetDto };

const insertPngChunk = (
  png: Buffer,
  type: string,
  data: Buffer,
): Buffer => {
  const idatOffset = png.indexOf(Buffer.from('IDAT', 'ascii')) - 4;
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(0, 8 + data.length);
  return Buffer.concat([
    png.subarray(0, idatOffset),
    chunk,
    png.subarray(idatOffset),
  ]);
};

runTests('Social private quarantine upload API', () => {
  const fixture = new SocialMediaUploadFixture(databaseUrl);

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  it('is disabled without explicit configuration and storage injection', async () => {
    const user = await fixture.register('disabled_media');
    const response = await fixture.createUpload(fixture.authApp, user, {
      byteSize: 1024,
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_UPLOADS_UNAVAILABLE' },
    });
    const count = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_media_assets;',
    );
    expect(count.rows[0]?.count).toBe('0');
  });

  it('accepts a narrowly signed PNG and exposes only owner-safe metadata', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const user = await fixture.register('valid_media');
    const png = await sharp({
      create: {
        width: 6,
        height: 4,
        channels: 4,
        background: { r: 10, g: 20, b: 30, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const create = await fixture.createUpload(app, user, {
      byteSize: png.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    expect(create.statusCode).toBe(200);
    const created = create.json() as CreateUploadResponse;
    expect(created.asset).toMatchObject({
      assetType: 'avatar',
      state: 'upload_pending',
      stateVersion: 1,
      declaredMediaType: 'image/png',
      declaredByteSize: png.length,
      source: null,
      publicDescriptor: null,
    });
    expect(created.upload).toMatchObject({
      method: 'PUT',
      headers: {
        'content-type': 'image/png',
        'content-length': String(png.length),
        'x-smart-fitness-upload-scope': 'private-quarantine-v1',
      },
    });
    expect(JSON.stringify(created)).not.toContain('quarantineObjectKey');
    expect(JSON.stringify(created)).not.toContain('provider');

    await storage.putSignedUpload(
      fixture.toSignedUpload(created.upload),
      png,
    );
    const complete = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(complete.statusCode).toBe(200);
    const completed = complete.json() as AssetResponse;
    expect(completed.asset).toMatchObject({
      state: 'quarantined',
      stateVersion: 2,
      source: {
        validationVersion: 1,
        mediaType: 'image/png',
        byteSize: png.length,
        width: 6,
        height: 4,
        pixelCount: 24,
      },
      publicDescriptor: null,
    });

    const get = await app.inject({
      method: 'GET',
      url: `/v1/social/media/assets/${created.asset.assetId}`,
      headers: fixture.auth(user.accessToken),
    });
    expect(get.statusCode).toBe(200);
    expect(get.json()).toEqual(completed);

    const publicCounts = await fixture.pool.query<{
      posts: string;
      notifications: string;
    }>(`select
      (select count(*) from social_workout_posts)::text as posts,
      (select count(*) from social_notifications)::text as notifications;`);
    expect(publicCounts.rows[0]).toEqual({ posts: '0', notifications: '0' });
  });

  it('replays create and completion but rejects key reuse and cross-owner reads', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const owner = await fixture.register('media_owner');
    const other = await fixture.register('media_other');
    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const key = `media-${randomUUID()}`;
    const first = await fixture.createUpload(app, owner, {
      byteSize: png.length,
      idempotencyKey: key,
    });
    const replay = await fixture.createUpload(app, owner, {
      byteSize: png.length,
      idempotencyKey: key,
    });
    expect(replay.statusCode).toBe(200);
    expect((replay.json() as CreateUploadResponse).asset.assetId).toBe(
      (first.json() as CreateUploadResponse).asset.assetId,
    );
    const reuse = await fixture.createUpload(app, owner, {
      mediaType: 'image/jpeg',
      byteSize: png.length,
      idempotencyKey: key,
    });
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_UPLOAD_IDEMPOTENCY_KEY_REUSE' },
    });

    const created = first.json() as CreateUploadResponse;
    const crossOwner = await app.inject({
      method: 'GET',
      url: `/v1/social/media/assets/${created.asset.assetId}`,
      headers: fixture.auth(other.accessToken),
    });
    expect(crossOwner.statusCode).toBe(404);

    await storage.putSignedUpload(fixture.toSignedUpload(created.upload), png);
    const completePayload = { schemaVersion: 1, expectedStateVersion: 1 };
    const complete = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(owner.accessToken),
      payload: completePayload,
    });
    const duplicate = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(owner.accessToken),
      payload: completePayload,
    });
    expect(complete.statusCode).toBe(200);
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toEqual(complete.json());
  });

  it('rejects unsupported declarations, APNG bytes, and malformed signatures', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const user = await fixture.register('invalid_media');
    const unsupported = await app.inject({
      method: 'POST',
      url: '/v1/social/media/uploads',
      headers: fixture.auth(user.accessToken),
      payload: {
        schemaVersion: 1,
        assetType: 'avatar',
        mediaType: 'image/gif',
        byteSize: 100,
        idempotencyKey: `media-${randomUUID()}`,
      },
    });
    expect(unsupported.statusCode).toBe(400);

    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const apng = insertPngChunk(png, 'acTL', Buffer.alloc(8));
    const create = await fixture.createUpload(app, user, {
      byteSize: apng.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    const created = create.json() as CreateUploadResponse;
    await storage.putSignedUpload(fixture.toSignedUpload(created.upload), apng);
    const complete = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(complete.statusCode).toBe(422);
    expect(complete.json()).toMatchObject({
      error: {
        code: 'SOCIAL_MEDIA_UPLOAD_VALIDATION_FAILED',
        details: { validationCode: 'animated_image' },
      },
    });
    const row = await fixture.pool.query<{
      state: string;
      state_reason_code: string;
      public_descriptor: unknown;
    }>(
      `select state, state_reason_code, public_descriptor
       from social_media_assets where id = $1;`,
      [created.asset.assetId],
    );
    expect(row.rows[0]).toEqual({
      state: 'failed',
      state_reason_code: 'validation_failed',
      public_descriptor: null,
    });
  });

  it('expires stale uploads and deletes private objects before user deletion', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const user = await fixture.register('expired_media');
    const body = Buffer.alloc(4);
    const create = await fixture.createUpload(app, user, {
      byteSize: body.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    const created = create.json() as CreateUploadResponse;
    await fixture.pool.query(
      `update social_media_assets
       set upload_expires_at = now() - interval '1 minute'
       where id = $1;`,
      [created.asset.assetId],
    );
    const expired = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(expired.statusCode).toBe(410);

    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const deletableResponse = await fixture.createUpload(app, user, {
      byteSize: png.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    const deletable = deletableResponse.json() as CreateUploadResponse;
    await storage.putSignedUpload(fixture.toSignedUpload(deletable.upload), png);
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${deletable.asset.assetId}`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toMatchObject({
      asset: { state: 'deleted', stateReasonCode: 'user_deleted' },
    });
    const dbRow = await fixture.pool.query<{
      quarantine_object_key: string;
    }>('select quarantine_object_key from social_media_assets where id = $1;', [
      deletable.asset.assetId,
    ]);
    expect(storage.hasPrivateObject(dbRow.rows[0]!.quarantine_object_key)).toBe(
      false,
    );
  });

  it('rate-limits repeated abusive upload creation', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const user = await fixture.register('rate_limited_media');
    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(
        await fixture.createUpload(app, user, {
          byteSize: 100,
          idempotencyKey: `media-abuse-${String(index).padStart(8, '0')}`,
        }),
      );
    }
    expect(responses.slice(0, 5).map((response) => response.statusCode)).toEqual([
      200, 200, 200, 200, 200,
    ]);
    expect(responses[5]?.statusCode).toBe(429);
    expect(responses[5]?.json()).toMatchObject({
      error: { code: 'SOCIAL_RATE_LIMITED' },
    });
    const count = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from social_media_assets;',
    );
    expect(count.rows[0]?.count).toBe('5');
  });
});
