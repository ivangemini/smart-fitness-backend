import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import type {
  SignedPrivateUploadDto,
  SocialMediaOwnerAssetDto,
} from '../src/modules/social-media/upload-contracts.js';
import {
  createSocialMediaCleanupService,
  SocialMediaCleanupError,
} from '../src/services/social-media-cleanup/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'media-cleanup-access-secret-00000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'media-cleanup-refresh-secret-000000000000001';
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

type StoredUpload = {
  assetId: string;
  userId: string;
  objectKey: string;
};

runTests('Social media retention cleanup against PostgreSQL', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    `smart_fitness_media_cleanup_${randomUUID().replaceAll('-', '')}`,
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const createStoredUpload = async (
    storage: DeterministicMemoryObjectStorageProvider,
    name: string,
    expiresAt: Date,
  ): Promise<StoredUpload> => {
    const app = fixture.createApp(true, storage);
    const user = await fixture.register(name);
    const body = Buffer.from('retained-upload');
    const response = await fixture.createUpload(app, user, {
      byteSize: body.length,
    });
    expect(response.statusCode).toBe(200);
    const created = response.json() as CreateUploadResponse;
    await storage.putSignedUpload(fixture.toSignedUpload(created.upload), body);
    await fixture.pool.query(
      `update social_media_assets set upload_expires_at = $1,
       updated_at = greatest(updated_at, $1)
       where id = $2;`,
      [expiresAt, created.asset.assetId],
    );
    const key = await fixture.pool.query<{ quarantine_object_key: string }>(
      `select quarantine_object_key from social_media_assets where id = $1;`,
      [created.asset.assetId],
    );
    return {
      assetId: created.asset.assetId,
      userId: user.user.id,
      objectKey: key.rows[0]!.quarantine_object_key,
    };
  };

  it('expires an abandoned upload, cleans it through a restart-safe claim, and audits the outcome', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const now = new Date(Date.now() + 60_000);
    const upload = await createStoredUpload(
      storage,
      'cleanup_expired',
      new Date(now.getTime() - 1_000),
    );
    const service = createSocialMediaCleanupService(
      fixture.db,
      storage,
      undefined,
      { now: () => now, leaseMs: 30_000 },
    );

    expect(await service.cleanupTerminalBatch(3)).toBe(1);
    expect(storage.hasPrivateObject(upload.objectKey)).toBe(false);
    const asset = await fixture.pool.query<{
      state: string;
      state_version: number;
      state_reason_code: string;
    }>(
      `select state, state_version, state_reason_code
       from social_media_assets where id = $1;`,
      [upload.assetId],
    );
    expect(asset.rows[0]).toEqual({
      state: 'failed',
      state_version: 2,
      state_reason_code: 'upload_expired',
    });
    const operation = await fixture.pool.query<{
      status: string;
      attempt_count: number;
    }>(
      `select status, attempt_count from social_media_cleanup_operations
       where asset_id = $1 and target = 'private_origins';`,
      [upload.assetId],
    );
    expect(operation.rows[0]).toEqual({
      status: 'completed',
      attempt_count: 2,
    });
    const events = await fixture.pool.query<{ event_type: string }>(
      `select event_type from social_media_cleanup_events
       where asset_id = $1 order by created_at, id;`,
      [upload.assetId],
    );
    expect(events.rows.map((row) => row.event_type)).toEqual(
      expect.arrayContaining(['claimed', 'completed']),
    );
    expect(events.rows).toHaveLength(3);
  });

  it('recovers an expired cleanup lease without duplicating deletion', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const now = new Date(Date.now() + 60_000);
    const upload = await createStoredUpload(
      storage,
      'cleanup_recovery',
      new Date(now.getTime() - 1_000),
    );
    await fixture.pool.query(
      `update social_media_cleanup_operations set
         status = 'claimed', claim_token = $1,
         claim_lease_expires_at = $2, attempt_count = 1
       where asset_id = $3 and target = 'private_origins';`,
      [randomUUID(), new Date(now.getTime() - 500), upload.assetId],
    );
    const service = createSocialMediaCleanupService(
      fixture.db,
      storage,
      undefined,
      { now: () => now, leaseMs: 30_000 },
    );

    expect(await service.cleanupTerminalBatch(3)).toBe(1);
    expect(storage.deletedObjectKeys).toEqual([upload.objectKey]);
    const events = await fixture.pool.query<{ event_type: string }>(
      `select event_type from social_media_cleanup_events
       where asset_id = $1 order by created_at, id;`,
      [upload.assetId],
    );
    expect(events.rows.map((row) => row.event_type)).toContain('recovered');
  });

  it('blocks scheduled and account cleanup while an internal legal hold is active', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const now = new Date(Date.now() + 60_000);
    const upload = await createStoredUpload(
      storage,
      'cleanup_hold',
      new Date(now.getTime() - 1_000),
    );
    await fixture.pool.query(
      `insert into social_media_legal_holds
       (asset_id, reason_code, hold_until, created_at, updated_at)
       values ($1, 'preservation_order', $2, $3, $3);`,
      [upload.assetId, new Date(now.getTime() + 86_400_000), now],
    );
    const service = createSocialMediaCleanupService(
      fixture.db,
      storage,
      undefined,
      { now: () => now, leaseMs: 30_000 },
    );

    expect(await service.cleanupTerminalBatch(3)).toBe(0);
    expect(storage.hasPrivateObject(upload.objectKey)).toBe(true);
    await expect(
      service.prepareAccountDeletion(upload.userId),
    ).rejects.toBeInstanceOf(SocialMediaCleanupError);
    await expect(
      service.prepareAccountDeletion(upload.userId),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_CLEANUP_LEGAL_HOLD_ACTIVE',
    });
  });

  it('purges a deletion tombstone only after byte cleanup completes', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const deletedAt = new Date(Date.now() + 60_000);
    const cleanupAt = new Date(deletedAt.getTime() + 31 * 86_400_000);
    const upload = await createStoredUpload(
      storage,
      'cleanup_tombstone',
      new Date(deletedAt.getTime() + 60_000),
    );
    await fixture.pool.query(
      `update social_media_assets set
         state = 'deleted', state_version = 2,
         state_reason_code = 'user_deleted', retention_until = $1,
         deleted_at = $1, updated_at = $1, last_transition_at = $1
       where id = $2;`,
      [deletedAt, upload.assetId],
    );
    const service = createSocialMediaCleanupService(
      fixture.db,
      storage,
      undefined,
      { now: () => cleanupAt, leaseMs: 30_000 },
    );

    expect(await service.cleanupTerminalBatch(4)).toBe(2);
    expect(storage.hasPrivateObject(upload.objectKey)).toBe(false);
    const asset = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count from social_media_assets where id = $1;`,
      [upload.assetId],
    );
    expect(asset.rows[0]?.count).toBe('0');
    const audit = await fixture.pool.query<{
      target: string;
      event_type: string;
    }>(
      `select target, event_type from social_media_cleanup_events
       where asset_id = $1 order by created_at, id;`,
      [upload.assetId],
    );
    expect(audit.rows).toEqual(
      expect.arrayContaining([
        { target: 'private_origins', event_type: 'completed' },
        { target: 'metadata_tombstone', event_type: 'completed' },
      ]),
    );
  });
});
