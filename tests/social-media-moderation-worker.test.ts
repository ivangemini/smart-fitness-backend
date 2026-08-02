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
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../src/modules/media-moderation/provider.js';
import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { SocialMediaImageNormalizer } from '../src/modules/social-media/image-normalizer.js';
import type {
  SignedPrivateUploadDto,
  SocialMediaOwnerAssetDto,
} from '../src/modules/social-media/upload-contracts.js';
import { SocialMediaModerationRepository } from '../src/repositories/social-media-moderation-repository.js';
import {
  SocialMediaModerationWorker,
  type MediaOcrTextModerator,
} from '../src/services/social-media-moderation/social-media-moderation-worker.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'media-moderation-access-secret-000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'media-moderation-refresh-secret-00000000000001';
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
      categories: [{ category: 'nudity', confidence: 'low', severity: 'low' }],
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
    output: { schemaVersion: 1, parserVersion: 1, text: 'Gym progress' },
  }),
});

const textModerator = (): MediaOcrTextModerator => ({
  moderateText: vi.fn(async (request) => {
    const outcome: ContentModerationOutcome = {
      schemaVersion: 1,
      policyVersion: 'social-text-v1',
      decision: 'allow',
      reasonCodes: [],
      contentHash: 'b'.repeat(64),
      terminalState: 'completed',
      failureCode: null,
      attempts: 1,
      retryable: false,
    };
    return { normalizedText: request.text.trim(), outcome };
  }),
});

runTests('Social media moderation worker against PostgreSQL', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    `smart_fitness_backend_media_worker_${randomUUID().replaceAll('-', '')}`,
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  it('normalizes an uploaded image privately, persists a bounded allow result, and cleans both private objects on deletion', async () => {
    const storage = new DeterministicMemoryObjectStorageProvider();
    const app = fixture.createApp(true, storage);
    const user = await fixture.register('moderation_worker_owner');
    const png = await sharp({
      create: {
        width: 12,
        height: 8,
        channels: 4,
        background: { r: 20, g: 40, b: 60, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const create = await fixture.createUpload(app, user, {
      byteSize: png.length,
      idempotencyKey: `media-${randomUUID()}`,
    });
    const created = create.json() as CreateUploadResponse;
    await storage.putSignedUpload(fixture.toSignedUpload(created.upload), png);
    const complete = await app.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${created.asset.assetId}/complete`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 1 },
    });
    expect(complete.statusCode).toBe(200);

    const imageClassifier = classifier();
    const imageOcr = ocr();
    const ocrModerator = textModerator();
    const workerNow = new Date(Date.now() + 60_000);
    const worker = new SocialMediaModerationWorker(
      new SocialMediaModerationRepository(fixture.db),
      storage,
      new SocialMediaImageNormalizer(),
      imageClassifier,
      imageOcr,
      ocrModerator,
      {
        now: () => workerNow,
        leaseMs: 30_000,
        maxProviderAttempts: 2,
        providerTimeoutMs: 1000,
      },
    );

    const moderated = await worker.processOwnedAsset(
      user.user.id,
      created.asset.assetId,
    );
    expect(moderated).toMatchObject({
      state: 'quarantined',
      stateVersion: 4,
      mediaModerationDecision: 'allow',
      mediaModerationFailureCode: null,
      publicDescriptor: null,
    });
    expect(moderated.normalizedMasterObjectKey).toMatch(
      /^private\/moderation\/v1\//u,
    );
    expect(storage.hasPrivateObject(moderated.normalizedMasterObjectKey!)).toBe(
      true,
    );

    const replay = await worker.processOwnedAsset(
      user.user.id,
      created.asset.assetId,
    );
    expect(replay.stateVersion).toBe(4);
    expect(imageClassifier.classifyImage).toHaveBeenCalledTimes(1);
    expect(imageOcr.extractText).toHaveBeenCalledTimes(1);
    expect(ocrModerator.moderateText).toHaveBeenCalledTimes(1);

    const ownerRead = await app.inject({
      method: 'GET',
      url: `/v1/social/media/assets/${created.asset.assetId}`,
      headers: fixture.auth(user.accessToken),
    });
    expect(ownerRead.statusCode).toBe(200);
    expect(ownerRead.json()).toMatchObject({
      asset: {
        state: 'quarantined',
        moderation: {
          schemaVersion: 1,
          policyVersion: 'social-image-v1',
          decision: 'allow',
          reasonCodes: [],
          failureCode: null,
        },
        publicDescriptor: null,
      },
    });
    expect(ownerRead.body).not.toContain('normalizedMasterObjectKey');
    expect(ownerRead.body).not.toContain('deterministic-classifier');
    expect(ownerRead.body).not.toContain('Gym progress');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/social/media/assets/${created.asset.assetId}`,
      headers: fixture.auth(user.accessToken),
      payload: { schemaVersion: 1, expectedStateVersion: 4 },
    });
    expect(deleted.statusCode).toBe(200);
    expect(storage.hasPrivateObject(moderated.quarantineObjectKey!)).toBe(
      false,
    );
    expect(storage.hasPrivateObject(moderated.normalizedMasterObjectKey!)).toBe(
      false,
    );
  });
});
