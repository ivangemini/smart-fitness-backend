import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import type { SocialMediaPublicDescriptor } from '../../modules/social-media/contracts.js';
import type {
  CreateSocialMediaAssetRowInput,
  TransitionSocialMediaAssetRowInput,
} from '../../repositories/social-media-asset-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import {
  SocialMediaService,
  SocialMediaServiceError,
  type SocialMediaAssetStore,
} from './social-media-service.js';

class InMemoryMediaAssetStore implements SocialMediaAssetStore {
  private readonly rows = new Map<string, SocialMediaAssetRow>();

  async getOwnedById(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    const row = this.rows.get(assetId);
    return row?.userId === userId ? row : null;
  }

  async createOwned(
    input: CreateSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow> {
    const existing = [...this.rows.values()].find(
      (row) =>
        row.userId === input.userId &&
        row.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return existing;
    const now = new Date('2026-08-02T00:00:00.000Z');
    const row: SocialMediaAssetRow = {
      id: randomUUID(),
      userId: input.userId,
      assetType: input.assetType,
      state: 'upload_pending',
      lifecycleVersion: 1,
      stateVersion: 1,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      stateReasonCode: null,
      quarantineObjectKey: null,
      uploadExpiresAt: null,
      declaredMediaType: null,
      declaredByteSize: null,
      uploadAttemptCount: 0,
      validationVersion: null,
      validatedMediaType: null,
      validatedByteSize: null,
      sourceWidth: null,
      sourceHeight: null,
      sourcePixelCount: null,
      sourceSha256: null,
      normalizationVersion: null,
      normalizedMasterObjectKey: null,
      normalizedMediaType: null,
      normalizedByteSize: null,
      normalizedWidth: null,
      normalizedHeight: null,
      normalizedPixelCount: null,
      normalizedSha256: null,
      mediaModerationSchemaVersion: null,
      mediaModerationPolicyVersion: null,
      mediaClassifierParserVersion: null,
      mediaOcrParserVersion: null,
      mediaClassifierProviderIdentifier: null,
      mediaClassifierModelIdentifier: null,
      mediaOcrProviderIdentifier: null,
      mediaOcrModelIdentifier: null,
      mediaClassifierSignals: [],
      mediaFitnessContexts: [],
      mediaRiskContexts: [],
      ocrTextHash: null,
      ocrTextLength: null,
      ocrModerationDecision: null,
      ocrModerationReasonCodes: [],
      mediaModerationDecision: null,
      mediaModerationReasonCodes: [],
      mediaModerationFailureCode: null,
      mediaModerationAttempts: null,
      mediaModerationLatencyMs: null,
      manualReviewDecision: null,
      manualReviewedAt: null,
      appealPendingAt: null,
      processingToken: null,
      processingLeaseExpiresAt: null,
      publicDescriptor: null,
      deliveryVersion: null,
      deliveryStartedAt: null,
      deliveryGeneratedAt: null,
      originCleanupAt: null,
      deliveryCleanupAt: null,
      retentionUntil: null,
      createdAt: now,
      updatedAt: now,
      lastTransitionAt: now,
      quarantinedAt: null,
      normalizedAt: null,
      moderatedAt: null,
      processingStartedAt: null,
      reviewRequiredAt: null,
      approvedAt: null,
      rejectedAt: null,
      failedAt: null,
      deletedAt: null,
    };
    this.rows.set(row.id, row);
    return row;
  }

  async transitionOwned(
    input: TransitionSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    const row = this.rows.get(input.assetId);
    if (
      !row ||
      row.userId !== input.userId ||
      row.state !== input.expectedState ||
      row.stateVersion !== input.expectedStateVersion ||
      (input.expectedProcessingToken !== null &&
        row.processingToken !== input.expectedProcessingToken)
    ) {
      return null;
    }
    const next: SocialMediaAssetRow = {
      ...row,
      state: input.nextState,
      stateVersion: input.expectedStateVersion + 1,
      stateReasonCode: input.nextStateReasonCode,
      processingToken: input.nextProcessingToken,
      processingLeaseExpiresAt: input.nextProcessingLeaseExpiresAt,
      publicDescriptor: input.nextPublicDescriptor,
      retentionUntil: input.nextRetentionUntil,
      updatedAt: input.transitionAt,
      lastTransitionAt: input.transitionAt,
      ...(input.timestampField
        ? { [input.timestampField]: input.transitionAt }
        : {}),
    };
    this.rows.set(next.id, next);
    return next;
  }

  async listExpiredProcessing(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.state === 'processing' &&
          row.processingLeaseExpiresAt !== null &&
          row.processingLeaseExpiresAt <= now,
      )
      .sort((left, right) =>
        left.processingLeaseExpiresAt!.getTime() ===
        right.processingLeaseExpiresAt!.getTime()
          ? left.id.localeCompare(right.id)
          : left.processingLeaseExpiresAt!.getTime() -
            right.processingLeaseExpiresAt!.getTime(),
      )
      .slice(0, limit);
  }
}

const createDescriptor = (
  assetId: string,
  assetType: 'avatar' | 'workout_post_image' = 'avatar',
): SocialMediaPublicDescriptor => {
  const specs =
    assetType === 'avatar'
      ? ([
          ['avatar_64', 64, 64],
          ['avatar_128', 128, 128],
          ['avatar_256', 256, 256],
          ['avatar_512', 512, 512],
        ] as const)
      : ([
          ['post_320', 320, 160],
          ['post_640', 640, 320],
          ['post_1080', 1080, 540],
          ['post_1440', 1440, 720],
        ] as const);
  return {
    schemaVersion: 1,
    assetId,
    assetType,
    width: assetType === 'avatar' ? 512 : 1440,
    height: assetType === 'avatar' ? 512 : 720,
    aspectRatio: assetType === 'avatar' ? 1 : 2,
    placeholder: { type: 'thumbhash', value: 'AAECAwQFBgcICQoL' },
    variants: Object.fromEntries(
      specs.map(([name, width, height]) => {
        const contentHash = 'a'.repeat(64);
        return [
          name,
          {
            width,
            height,
            mimeType: 'image/jpeg' as const,
            contentHash,
            url: `https://media.example.test/public/social-media/v1/${assetId}/${name}/${contentHash}.jpg`,
          },
        ];
      }),
    ) as SocialMediaPublicDescriptor['variants'],
  };
};

const createAsset = async (
  service: SocialMediaService,
  userId: string,
  assetType: 'avatar' | 'workout_post_image' = 'avatar',
  idempotencyKey = 'media-request-00000001',
) =>
  service.createOwnedAsset(userId, {
    schemaVersion: 1,
    assetType,
    idempotencyKey,
  });

describe('SocialMediaService', () => {
  it('deduplicates identical delivery and rejects key reuse with another request', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const first = await createAsset(service, userId);
    const replay = await createAsset(service, userId);
    expect(replay.assetId).toBe(first.assetId);
    expect(replay.stateVersion).toBe(1);

    await expect(
      createAsset(
        service,
        userId,
        'workout_post_image',
        'media-request-00000001',
      ),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_IDEMPOTENCY_KEY_REUSE',
    });
  });

  it('enforces ownership without revealing a cross-owner asset', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const ownerId = randomUUID();
    const asset = await createAsset(service, ownerId);
    await expect(
      service.getOwnedAsset(randomUUID(), asset.assetId),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_ASSET_NOT_FOUND' });
  });

  it('rejects an approved descriptor for another media asset type', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const created = await createAsset(
      service,
      userId,
      'workout_post_image',
      'media-request-00000002',
    );
    const quarantined = await service.markQuarantined(
      userId,
      created.assetId,
      created.stateVersion,
    );
    const started = await service.beginProcessing(
      userId,
      created.assetId,
      quarantined.stateVersion,
    );

    await expect(
      service.completeProcessing(userId, created.assetId, {
        expectedStateVersion: started.asset.stateVersion,
        processingToken: started.processingToken,
        nextState: 'approved',
        reasonCode: null,
        publicDescriptor: createDescriptor(created.assetId, 'avatar'),
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_INVALID_TRANSITION' });
  });

  it('uses state version and processing token to reject stale worker results', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const created = await createAsset(service, userId);
    const quarantined = await service.markQuarantined(
      userId,
      created.assetId,
      created.stateVersion,
      new Date('2026-08-02T00:01:00.000Z'),
    );
    const started = await service.beginProcessing(
      userId,
      created.assetId,
      quarantined.stateVersion,
      {
        leaseMs: 30_000,
        now: new Date('2026-08-02T00:02:00.000Z'),
      },
    );
    expect(started.asset.state).toBe('processing');

    await expect(
      service.completeProcessing(userId, created.assetId, {
        expectedStateVersion: quarantined.stateVersion,
        processingToken: started.processingToken,
        nextState: 'approved',
        reasonCode: null,
        publicDescriptor: createDescriptor(created.assetId),
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_STALE_STATE' });

    const approved = await service.completeProcessing(userId, created.assetId, {
      expectedStateVersion: started.asset.stateVersion,
      processingToken: started.processingToken,
      nextState: 'approved',
      reasonCode: null,
      publicDescriptor: createDescriptor(created.assetId),
      now: new Date('2026-08-02T00:02:10.000Z'),
    });
    expect(approved.state).toBe('approved');
    expect(approved.publicDescriptor?.assetId).toBe(created.assetId);

    await expect(
      service.completeProcessing(userId, created.assetId, {
        expectedStateVersion: started.asset.stateVersion,
        processingToken: started.processingToken,
        nextState: 'rejected',
        reasonCode: 'moderation_rejected',
        publicDescriptor: null,
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_STALE_STATE' });
  });

  it('recovers an expired worker lease and rejects its later result', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const created = await createAsset(service, userId);
    const quarantined = await service.markQuarantined(
      userId,
      created.assetId,
      1,
    );
    const started = await service.beginProcessing(
      userId,
      created.assetId,
      quarantined.stateVersion,
      {
        leaseMs: 30_000,
        now: new Date('2026-08-02T00:00:00.000Z'),
      },
    );

    await expect(
      service.recoverStaleProcessing(new Date('2026-08-02T00:00:29.000Z')),
    ).resolves.toBe(0);
    await expect(
      service.recoverStaleProcessing(new Date('2026-08-02T00:00:31.000Z')),
    ).resolves.toBe(1);
    const recovered = await service.getOwnedAsset(userId, created.assetId);
    expect(recovered.state).toBe('quarantined');
    expect(recovered.stateReasonCode).toBe('worker_lease_expired');
    expect(recovered.stateVersion).toBe(started.asset.stateVersion + 1);

    await expect(
      service.completeProcessing(userId, created.assetId, {
        expectedStateVersion: started.asset.stateVersion,
        processingToken: started.processingToken,
        nextState: 'failed',
        reasonCode: 'processing_failed',
        publicDescriptor: null,
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_STALE_STATE' });
  });

  it('makes deletion idempotent and removes public delivery data', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const created = await createAsset(service, userId);
    const quarantined = await service.markQuarantined(
      userId,
      created.assetId,
      1,
    );
    const started = await service.beginProcessing(
      userId,
      created.assetId,
      quarantined.stateVersion,
    );
    const approved = await service.completeProcessing(userId, created.assetId, {
      expectedStateVersion: started.asset.stateVersion,
      processingToken: started.processingToken,
      nextState: 'approved',
      reasonCode: null,
      publicDescriptor: createDescriptor(created.assetId),
    });
    const deleted = await service.deleteOwnedAsset(
      userId,
      created.assetId,
      approved.stateVersion,
    );
    expect(deleted.state).toBe('deleted');
    expect(deleted.publicDescriptor).toBeNull();
    expect(deleted.stateReasonCode).toBe('user_deleted');

    await expect(
      service.deleteOwnedAsset(userId, created.assetId, deleted.stateVersion),
    ).resolves.toEqual(deleted);
    await expect(
      service.deleteOwnedAsset(userId, created.assetId, approved.stateVersion),
    ).rejects.toBeInstanceOf(SocialMediaServiceError);
  });
});
