import { createHash, randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { vi } from 'vitest';

import type {
  ContentModerationOutcome,
  ModerateTextRequest,
  ModeratedText,
} from '../../modules/content-moderation/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../../modules/media-moderation/provider.js';
import { DeterministicMemoryObjectStorageProvider } from '../../modules/object-storage/memory-provider.js';
import { SocialMediaImageNormalizer } from '../../modules/social-media/image-normalizer.js';
import type {
  ClaimMediaModerationRowInput,
  CompleteMediaModerationRowInput,
  FailMediaModerationRowInput,
} from '../../repositories/social-media-moderation-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import {
  SocialMediaModerationWorker,
  type MediaOcrTextModerator,
  type SocialMediaModerationStore,
} from './social-media-moderation-worker.js';

const now = new Date('2026-08-02T00:00:00.000Z');

const createRow = (input: {
  userId: string;
  assetId: string;
  objectKey: string;
  body: Buffer;
  assetType?: SocialMediaAssetRow['assetType'];
}): SocialMediaAssetRow => ({
  id: input.assetId,
  userId: input.userId,
  assetType: input.assetType ?? 'avatar',
  state: 'quarantined',
  lifecycleVersion: 1,
  stateVersion: 2,
  idempotencyKey: 'media-moderation-test-0001',
  requestHash: 'a'.repeat(64),
  stateReasonCode: null,
  quarantineObjectKey: input.objectKey,
  uploadExpiresAt: new Date('2026-08-02T00:10:00.000Z'),
  declaredMediaType: 'image/jpeg',
  declaredByteSize: input.body.length,
  uploadAttemptCount: 1,
  validationVersion: 1,
  validatedMediaType: 'image/jpeg',
  validatedByteSize: input.body.length,
  sourceWidth: 20,
  sourceHeight: 10,
  sourcePixelCount: 200,
  sourceSha256: createHash('sha256').update(input.body).digest('hex'),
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
  quarantinedAt: now,
  normalizedAt: null,
  moderatedAt: null,
  processingStartedAt: null,
  reviewRequiredAt: null,
  approvedAt: null,
  rejectedAt: null,
  failedAt: null,
  deletedAt: null,
});

export class InMemoryModerationStore implements SocialMediaModerationStore {
  staleOnComplete = false;

  constructor(private row: SocialMediaAssetRow) {}

  async getOwnedById(userId: string, assetId: string) {
    return this.row.userId === userId && this.row.id === assetId
      ? this.row
      : null;
  }

  async claimOwned(input: ClaimMediaModerationRowInput) {
    if (
      this.row.id !== input.assetId ||
      this.row.userId !== input.userId ||
      this.row.state !== 'quarantined' ||
      this.row.stateVersion !== input.expectedStateVersion ||
      this.row.mediaModerationDecision !== null
    ) {
      return null;
    }
    this.row = {
      ...this.row,
      state: 'processing',
      stateVersion: this.row.stateVersion + 1,
      stateReasonCode: null,
      processingToken: input.processingToken,
      processingLeaseExpiresAt: input.leaseExpiresAt,
      processingStartedAt: input.now,
      updatedAt: input.now,
      lastTransitionAt: input.now,
    };
    return this.row;
  }

  async completeOwned(input: CompleteMediaModerationRowInput) {
    if (this.staleOnComplete) {
      this.row = {
        ...this.row,
        state: 'quarantined',
        stateVersion: this.row.stateVersion + 1,
        stateReasonCode: 'worker_lease_expired',
        processingToken: null,
        processingLeaseExpiresAt: null,
      };
      return null;
    }
    if (
      this.row.state !== 'processing' ||
      this.row.stateVersion !== input.expectedStateVersion ||
      this.row.processingToken !== input.processingToken
    ) {
      return null;
    }
    const state =
      input.decision === 'allow'
        ? 'quarantined'
        : input.decision === 'review_required'
          ? 'review_required'
          : 'rejected';
    this.row = {
      ...this.row,
      state,
      stateVersion: this.row.stateVersion + 1,
      stateReasonCode:
        input.decision === 'allow'
          ? null
          : input.decision === 'review_required'
            ? 'moderation_review_required'
            : 'moderation_rejected',
      normalizationVersion: input.master.normalizationVersion,
      normalizedMasterObjectKey: input.master.objectKey,
      normalizedMediaType: input.master.mediaType,
      normalizedByteSize: input.master.byteSize,
      normalizedWidth: input.master.width,
      normalizedHeight: input.master.height,
      normalizedPixelCount: input.master.pixelCount,
      normalizedSha256: input.master.sha256,
      mediaModerationSchemaVersion: input.classifier.schemaVersion,
      mediaModerationPolicyVersion: input.classifier.policyVersion,
      mediaClassifierParserVersion: input.classifier.parserVersion,
      mediaOcrParserVersion: 1,
      mediaClassifierProviderIdentifier: input.classifierProviderIdentifier,
      mediaClassifierModelIdentifier: input.classifierModelIdentifier,
      mediaOcrProviderIdentifier: input.ocrProviderIdentifier,
      mediaOcrModelIdentifier: input.ocrModelIdentifier,
      mediaClassifierSignals: input.classifier.categories,
      mediaFitnessContexts: input.classifier.fitnessContexts,
      mediaRiskContexts: input.classifier.riskContexts,
      ocrTextHash: input.ocrTextHash,
      ocrTextLength: input.ocrTextLength,
      ocrModerationDecision: input.ocrModerationDecision,
      ocrModerationReasonCodes: input.ocrModerationReasonCodes,
      mediaModerationDecision: input.decision,
      mediaModerationReasonCodes: input.reasonCodes,
      mediaModerationFailureCode: input.failureCode,
      mediaModerationAttempts: input.attempts,
      mediaModerationLatencyMs: input.latencyMs,
      processingToken: null,
      processingLeaseExpiresAt: null,
      normalizedAt: input.now,
      moderatedAt: input.now,
      reviewRequiredAt: input.decision === 'review_required' ? input.now : null,
      rejectedAt: input.decision === 'reject' ? input.now : null,
      updatedAt: input.now,
      lastTransitionAt: input.now,
    };
    return this.row;
  }

  async failOwned(input: FailMediaModerationRowInput) {
    if (
      this.row.state !== 'processing' ||
      this.row.stateVersion !== input.expectedStateVersion ||
      this.row.processingToken !== input.processingToken
    ) {
      return null;
    }
    this.row = {
      ...this.row,
      state: 'failed',
      stateVersion: this.row.stateVersion + 1,
      stateReasonCode: 'processing_failed',
      processingToken: null,
      processingLeaseExpiresAt: null,
      failedAt: input.now,
      retentionUntil: input.now,
      updatedAt: input.now,
      lastTransitionAt: input.now,
    };
    return this.row;
  }

  async listReady(limit: number) {
    return this.row.state === 'quarantined' &&
      this.row.mediaModerationDecision === null
      ? [this.row].slice(0, limit)
      : [];
  }

  async listExpiredProcessing(at: Date, limit: number) {
    return this.row.state === 'processing' &&
      this.row.processingLeaseExpiresAt !== null &&
      this.row.processingLeaseExpiresAt <= at
      ? [this.row].slice(0, limit)
      : [];
  }

  async recoverExpired(row: SocialMediaAssetRow, at: Date) {
    if (
      this.row.id !== row.id ||
      this.row.state !== 'processing' ||
      this.row.processingToken !== row.processingToken
    ) {
      return null;
    }
    this.row = {
      ...this.row,
      state: 'quarantined',
      stateVersion: this.row.stateVersion + 1,
      stateReasonCode: 'worker_lease_expired',
      processingToken: null,
      processingLeaseExpiresAt: null,
      updatedAt: at,
      lastTransitionAt: at,
    };
    return this.row;
  }
}

const createTextOutcome = (
  decision: ContentModerationOutcome['decision'] = 'allow',
): ContentModerationOutcome => ({
  schemaVersion: 1,
  policyVersion: 'social-text-v1',
  decision,
  reasonCodes: [],
  contentHash: 'b'.repeat(64),
  terminalState: 'completed',
  failureCode: null,
  attempts: 1,
  retryable: false,
});

export const createTextModerator = (
  decision: ContentModerationOutcome['decision'] = 'allow',
): MediaOcrTextModerator => ({
  moderateText: vi.fn(
    async (request: ModerateTextRequest): Promise<ModeratedText> => ({
      normalizedText: request.text.trim(),
      outcome: createTextOutcome(decision),
    }),
  ),
});

export const safeClassifier = (): MediaClassifierProvider => ({
  classifyImage: vi.fn().mockResolvedValue({
    status: 'completed',
    provider: 'fake-classifier',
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

export const safeOcr = (): MediaOcrProvider => ({
  extractText: vi.fn().mockResolvedValue({
    status: 'completed',
    provider: 'fake-ocr',
    model: 'ocr-v1',
    latencyMs: 3,
    output: { schemaVersion: 1, parserVersion: 1, text: 'Gym progress' },
  }),
});

export const setup = async (input?: {
  classifier?: MediaClassifierProvider;
  ocr?: MediaOcrProvider;
  textModerator?: MediaOcrTextModerator;
  clock?: () => Date;
  assetType?: SocialMediaAssetRow['assetType'];
}) => {
  const body = await sharp({
    create: {
      width: 20,
      height: 10,
      channels: 3,
      background: { r: 30, g: 60, b: 90 },
    },
  })
    .jpeg()
    .toBuffer();
  const userId = randomUUID();
  const assetId = randomUUID();
  const objectKey = `private/quarantine/v1/${userId}/${assetId}/source`;
  const storage = new DeterministicMemoryObjectStorageProvider();
  await storage.putPrivateObject({
    objectKey,
    contentType: 'image/jpeg',
    body,
    createdAt: now,
  });
  const store = new InMemoryModerationStore(
    createRow({
      userId,
      assetId,
      objectKey,
      body,
      ...(input?.assetType ? { assetType: input.assetType } : {}),
    }),
  );
  const worker = new SocialMediaModerationWorker(
    store,
    storage,
    new SocialMediaImageNormalizer(),
    input?.classifier ?? safeClassifier(),
    input?.ocr ?? safeOcr(),
    input?.textModerator ?? createTextModerator(),
    {
      now: input?.clock ?? (() => new Date('2026-08-02T00:01:00.000Z')),
      maxProviderAttempts: 2,
      providerTimeoutMs: 1000,
      leaseMs: 30_000,
    },
  );
  return { worker, store, storage, userId, assetId };
};
