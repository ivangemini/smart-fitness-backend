import { randomUUID } from 'node:crypto';

import sharp from 'sharp';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { ContentModerationOutcome } from '../src/modules/content-moderation/contracts.js';
import {
  buildManagedMediaVariantObjectKey,
  DeterministicMemoryMediaDeliveryProvider,
  hashManagedMediaBody,
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  type ManagedMediaDeliveryProvider,
  type ManagedMediaObjectMetadata,
  type PutImmutableMediaObjectInput,
} from '../src/modules/media-delivery/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../src/modules/media-moderation/provider.js';
import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  SocialMediaImageDerivativeGenerator,
  SocialMediaImageNormalizer,
} from '../src/modules/social-media/index.js';
import type {
  SignedPrivateUploadDto,
  SocialMediaOwnerAssetDto,
} from '../src/modules/social-media/upload-contracts.js';
import { SocialMediaDeliveryRepository } from '../src/repositories/social-media-delivery-repository.js';
import { SocialMediaModerationRepository } from '../src/repositories/social-media-moderation-repository.js';
import { createSocialMediaCleanupService } from '../src/services/social-media-cleanup/index.js';
import {
  SocialMediaDeliveryWorker,
  SocialMediaDeliveryWorkerError,
} from '../src/services/social-media-delivery/index.js';
import {
  SocialMediaModerationWorker,
  type MediaOcrTextModerator,
} from '../src/services/social-media-moderation/social-media-moderation-worker.js';
import {
  type MediaTestUser,
  SocialMediaUploadFixture,
} from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'media-delivery-access-secret-00000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'media-delivery-refresh-secret-000000000000001';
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

const classifier = (): MediaClassifierProvider => ({
  classifyImage: vi.fn().mockResolvedValue({
    status: 'completed',
    provider: 'deterministic-classifier',
    model: 'fitness-v1',
    latencyMs: 4,
    output: {
      schemaVersion: 1,
      parserVersion: 1,
      policyVersion: 'social-image-v1',
      categories: [],
      fitnessContexts: ['adult_gym_photo'],
      riskContexts: [],
    },
  }),
});

const ocr = (): MediaOcrProvider => ({
  extractText: vi.fn().mockResolvedValue({
    status: 'completed',
    provider: 'deterministic-ocr',
    model: 'ocr-v1',
    latencyMs: 3,
    output: { schemaVersion: 1, parserVersion: 1, text: '' },
  }),
});

const textModerator = (): MediaOcrTextModerator => ({
  moderateText: vi.fn(async () => {
    const outcome: ContentModerationOutcome = {
      schemaVersion: 1,
      policyVersion: 'social-text-v1',
      decision: 'allow',
      reasonCodes: [],
      contentHash: 'b'.repeat(64),
      terminalState: 'completed',
      failureCode: null,
      attempts: 0,
      retryable: false,
    };
    return { normalizedText: '', outcome };
  }),
});

class PausingDeliveryProvider implements ManagedMediaDeliveryProvider {
  readonly inner = new DeterministicMemoryMediaDeliveryProvider();
  private releaseFirstPut!: () => void;
  private firstPutStarted!: () => void;
  readonly firstPut = new Promise<void>((resolve) => {
    this.firstPutStarted = resolve;
  });
  private readonly firstPutGate = new Promise<void>((resolve) => {
    this.releaseFirstPut = resolve;
  });
  private calls = 0;

  async putImmutableObject(
    input: PutImmutableMediaObjectInput,
  ): Promise<ManagedMediaObjectMetadata> {
    const metadata = await this.inner.putImmutableObject(input);
    this.calls += 1;
    if (this.calls === 1) {
      this.firstPutStarted();
      await this.firstPutGate;
    }
    return metadata;
  }

  headImmutableObject(objectKey: string) {
    return this.inner.headImmutableObject(objectKey);
  }

  deleteImmutableObject(objectKey: string) {
    return this.inner.deleteImmutableObject(objectKey);
  }

  deleteImmutableObjectsByPrefix(prefix: string) {
    return this.inner.deleteImmutableObjectsByPrefix(prefix);
  }

  buildPublicUrl(objectKey: string): string {
    return this.inner.buildPublicUrl(objectKey);
  }

  release(): void {
    this.releaseFirstPut();
  }
}

runTests('Social media approved delivery against PostgreSQL', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    `smart_fitness_backend_media_delivery_${randomUUID().replaceAll('-', '')}`,
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const createModeratedAsset = async (
    storage: DeterministicMemoryObjectStorageProvider,
    delivery: ManagedMediaDeliveryProvider,
    user: MediaTestUser,
  ) => {
    const app = fixture.createApp(true, storage, delivery);
    const source = await sharp({
      create: {
        width: 720,
        height: 480,
        channels: 3,
        background: { r: 24, g: 80, b: 130 },
      },
    })
      .png()
      .toBuffer();
    const create = await fixture.createUpload(app, user, {
      byteSize: source.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    expect(create.statusCode).toBe(200);
    const created = create.json() as CreateUploadResponse;
    await storage.putSignedUpload(
      fixture.toSignedUpload(created.upload),
      source,
    );
    const complete = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(complete.statusCode).toBe(200);
    const moderationNow = new Date(Date.now() + 60_000);
    const moderated = await new SocialMediaModerationWorker(
      new SocialMediaModerationRepository(fixture.db),
      storage,
      new SocialMediaImageNormalizer(),
      classifier(),
      ocr(),
      textModerator(),
      { now: () => moderationNow, leaseMs: 30_000 },
    ).processOwnedAsset(user.user.id, created.asset.assetId);
    expect(moderated).toMatchObject({
      state: 'quarantined',
      stateVersion: 4,
      mediaModerationDecision: 'allow',
      publicDescriptor: null,
    });
    return { app, asset: moderated };
  };

  const createDeliveryWorker = (
    storage: DeterministicMemoryObjectStorageProvider,
    delivery: ManagedMediaDeliveryProvider,
  ) =>
    new SocialMediaDeliveryWorker(
      new SocialMediaDeliveryRepository(fixture.db),
      storage,
      delivery,
      new SocialMediaImageDerivativeGenerator(),
      createSocialMediaCleanupService(fixture.db, storage, delivery),
      { now: () => new Date(Date.now() + 120_000), leaseMs: 30_000 },
    );

  it('publishes the exact immutable avatar set, exposes it only when approved, and retries cleanup after restart', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const delivery = new DeterministicMemoryMediaDeliveryProvider();
    const user = await fixture.register('delivery_owner');
    const { asset } = await createModeratedAsset(storage, delivery, user);
    const worker = createDeliveryWorker(storage, delivery);

    const approved = await worker.processOwnedAsset(user.user.id, asset.id);
    expect(approved).toMatchObject({
      state: 'approved',
      stateVersion: 6,
      deliveryVersion: 1,
      mediaModerationDecision: 'allow',
      originCleanupAt: expect.any(Date),
    });
    expect(Object.keys(approved.publicDescriptor?.variants ?? {})).toEqual([
      'avatar_64',
      'avatar_128',
      'avatar_256',
      'avatar_512',
    ]);
    expect(delivery.listImmutableObjectKeys()).toHaveLength(4);
    expect(storage.hasPrivateObject(asset.quarantineObjectKey!)).toBe(false);
    expect(storage.hasPrivateObject(asset.normalizedMasterObjectKey!)).toBe(
      false,
    );

    const putCalls = delivery.putCallCount;
    expect((await worker.processOwnedAsset(user.user.id, asset.id)).state).toBe(
      'approved',
    );
    expect(delivery.putCallCount).toBe(putCalls);

    const appWithoutDelivery = fixture.createApp(true, storage);
    const failedCleanup = await appWithoutDelivery.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${asset.id}`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 6 },
    });
    expect(failedCleanup.statusCode).toBe(503);
    expect(delivery.listImmutableObjectKeys()).toHaveLength(4);

    const resumedApp = fixture.createApp(true, storage, delivery);
    const resumed = await resumedApp.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${asset.id}`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 7 },
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json()).toMatchObject({
      asset: { state: 'deleted', publicDescriptor: null },
    });
    expect(delivery.listImmutableObjectKeys()).toEqual([]);
  });

  it('removes partial derivatives, records a retryable bounded state, and succeeds on replay', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const delivery = new DeterministicMemoryMediaDeliveryProvider();
    delivery.failOnPutCall(2);
    const user = await fixture.register('delivery_retry_owner');
    const { asset } = await createModeratedAsset(storage, delivery, user);
    const worker = createDeliveryWorker(storage, delivery);

    await expect(
      worker.processOwnedAsset(user.user.id, asset.id),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_DELIVERY_PROVIDER_UNAVAILABLE',
    });
    expect(delivery.listImmutableObjectKeys()).toEqual([]);
    const failed = await new SocialMediaDeliveryRepository(
      fixture.db,
    ).getOwnedById(user.user.id, asset.id);
    expect(failed).toMatchObject({
      state: 'quarantined',
      stateVersion: 6,
      stateReasonCode: 'delivery_generation_failed',
      deliveryVersion: 1,
      deliveryStartedAt: expect.any(Date),
      deliveryGeneratedAt: null,
      publicDescriptor: null,
    });

    delivery.failOnPutCall(null);
    const approved = await worker.processOwnedAsset(user.user.id, asset.id);
    expect(approved).toMatchObject({ state: 'approved', stateVersion: 8 });
    expect(delivery.listImmutableObjectKeys()).toHaveLength(4);
  });

  it('prevents a stale worker from publishing after a concurrent deletion', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const delivery = new PausingDeliveryProvider();
    const user = await fixture.register('delivery_race_owner');
    const { app, asset } = await createModeratedAsset(storage, delivery, user);
    const worker = createDeliveryWorker(storage, delivery);

    const processing = worker.processOwnedAsset(user.user.id, asset.id);
    await delivery.firstPut;
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${asset.id}`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 5 },
    });
    expect(deleted.statusCode).toBe(200);
    delivery.release();
    await expect(processing).rejects.toBeInstanceOf(
      SocialMediaDeliveryWorkerError,
    );

    const final = await new SocialMediaDeliveryRepository(
      fixture.db,
    ).getOwnedById(user.user.id, asset.id);
    expect(final).toMatchObject({
      state: 'deleted',
      stateVersion: 6,
      publicDescriptor: null,
    });
    expect(delivery.inner.listImmutableObjectKeys()).toEqual([]);
  });

  it('cleans private and public media before account-deletion cascade', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const delivery = new DeterministicMemoryMediaDeliveryProvider();
    const user = await fixture.register('delivery_account_owner');
    const first = await createModeratedAsset(storage, delivery, user);
    const second = await createModeratedAsset(storage, delivery, user);
    await createDeliveryWorker(storage, delivery).processOwnedAsset(
      user.user.id,
      first.asset.id,
    );
    expect(delivery.listImmutableObjectKeys()).toHaveLength(4);
    expect(
      storage.hasPrivateObject(second.asset.normalizedMasterObjectKey!),
    ).toBe(true);

    const deleted = await first.app.inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: fixture.auth(user.accessToken),
      payload: { password: 'StrongPass123!' },
    });
    expect(deleted.statusCode).toBe(200);
    expect(delivery.listImmutableObjectKeys()).toEqual([]);
    expect(storage.hasPrivateObject(second.asset.quarantineObjectKey!)).toBe(
      false,
    );
    expect(
      storage.hasPrivateObject(second.asset.normalizedMasterObjectKey!),
    ).toBe(false);
    const remaining = await fixture.pool.query<{ count: string }>(
      'select count(*)::text as count from users where id = $1;',
      [user.user.id],
    );
    expect(remaining.rows[0]?.count).toBe('0');
  });

  it('cleans stale partial objects before recovering an expired delivery lease', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const delivery = new DeterministicMemoryMediaDeliveryProvider();
    const user = await fixture.register('delivery_recovery_owner');
    const { asset } = await createModeratedAsset(storage, delivery, user);
    const repository = new SocialMediaDeliveryRepository(fixture.db);
    const claimAt = new Date(Date.now() + 120_000);
    const processingToken = randomUUID();
    const claimed = await repository.claimOwned({
      assetId: asset.id,
      userId: user.user.id,
      expectedStateVersion: 4,
      processingToken,
      leaseExpiresAt: new Date(claimAt.getTime() + 30_000),
      now: claimAt,
    });
    expect(claimed).toMatchObject({ state: 'processing', stateVersion: 5 });
    const partial = Buffer.from('partial-jpeg-derivative');
    const contentHash = hashManagedMediaBody(partial);
    await delivery.putImmutableObject({
      objectKey: buildManagedMediaVariantObjectKey({
        ownerId: user.user.id,
        assetId: asset.id,
        variantName: 'avatar_64',
        contentHash,
      }),
      contentType: 'image/jpeg',
      body: partial,
      contentHash,
      cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    });

    const worker = new SocialMediaDeliveryWorker(
      repository,
      storage,
      delivery,
      new SocialMediaImageDerivativeGenerator(),
      createSocialMediaCleanupService(fixture.db, storage, delivery),
      {
        now: () => new Date(claimAt.getTime() + 60_000),
        leaseMs: 30_000,
      },
    );
    expect(await worker.recoverExpiredProcessing()).toBe(1);
    expect(delivery.listImmutableObjectKeys()).toEqual([]);
    expect(await repository.getOwnedById(user.user.id, asset.id)).toMatchObject(
      {
        state: 'quarantined',
        stateVersion: 6,
        stateReasonCode: 'worker_lease_expired',
        deliveryVersion: 1,
      },
    );
  });
});
