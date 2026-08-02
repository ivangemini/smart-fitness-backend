import { createHash, randomUUID } from 'node:crypto';

import type {
  ContentModerationOutcome,
  ModerateTextRequest,
  ModeratedText,
} from '../../modules/content-moderation/index.js';
import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  decideMediaModeration,
  type MediaClassifierOutput,
  type MediaModerationDecision,
  type MediaModerationReasonCode,
} from '../../modules/media-moderation/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../../modules/media-moderation/provider.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaImageNormalizer } from '../../modules/social-media/image-normalizer.js';
import type { SocialMediaModerationRepository } from '../../repositories/social-media-moderation-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import {
  emptyMediaClassifierOutput,
  runMediaClassifier,
  runMediaOcr,
  type FailedProviderRun,
} from './provider-runner.js';

const DEFAULT_LEASE_MS = 5 * 60 * 1000;
const MIN_LEASE_MS = 30 * 1000;
const MAX_LEASE_MS = 15 * 60 * 1000;
const MAX_BATCH = 100;

export const SOCIAL_MEDIA_MODERATION_WORKER_ERROR_CODES = [
  'SOCIAL_MEDIA_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_MODERATION_NOT_READY',
  'SOCIAL_MEDIA_MODERATION_STALE_RESULT',
  'SOCIAL_MEDIA_MODERATION_STORAGE_UNAVAILABLE',
  'SOCIAL_MEDIA_MODERATION_INVALID_SOURCE',
  'SOCIAL_MEDIA_MODERATION_PROCESSING_FAILED',
] as const;
export type SocialMediaModerationWorkerErrorCode =
  (typeof SOCIAL_MEDIA_MODERATION_WORKER_ERROR_CODES)[number];

export class SocialMediaModerationWorkerError extends Error {
  constructor(
    readonly code: SocialMediaModerationWorkerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaModerationWorkerError';
  }
}

export interface MediaOcrTextModerator {
  moderateText(request: ModerateTextRequest): Promise<ModeratedText>;
}

export type SocialMediaModerationStore = Pick<
  SocialMediaModerationRepository,
  | 'getOwnedById'
  | 'claimOwned'
  | 'completeOwned'
  | 'failOwned'
  | 'listReady'
  | 'listExpiredProcessing'
  | 'recoverExpired'
>;

export type SocialMediaModerationWorkerOptions = {
  maxProviderAttempts?: number;
  providerTimeoutMs?: number;
  leaseMs?: number;
  now?: () => Date;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaModerationWorkerError(
      'SOCIAL_MEDIA_ASSET_NOT_FOUND',
      'Social media asset was not found',
    );
  }
  return row;
};

const requireValidatedSource = (row: SocialMediaAssetRow) => {
  if (
    row.quarantineObjectKey === null ||
    row.validatedMediaType === null ||
    row.validatedByteSize === null ||
    row.sourceSha256 === null
  ) {
    throw new SocialMediaModerationWorkerError(
      'SOCIAL_MEDIA_MODERATION_INVALID_SOURCE',
      'Social media asset has no authoritative private source',
    );
  }
  return {
    objectKey: row.quarantineObjectKey,
    mediaType: row.validatedMediaType,
    byteSize: row.validatedByteSize,
    sha256: row.sourceSha256,
  };
};

const syntheticOcrOutcome = (
  terminalState: ContentModerationOutcome['terminalState'],
): ContentModerationOutcome => ({
  schemaVersion: 1,
  policyVersion: 'social-text-v1',
  decision: 'review_required',
  reasonCodes: [],
  contentHash: '0'.repeat(64),
  terminalState,
  failureCode:
    terminalState === 'unavailable'
      ? 'provider_unavailable'
      : terminalState === 'timeout'
        ? 'provider_timeout'
        : terminalState === 'invalid_result'
          ? 'provider_invalid_result'
          : 'provider_non_retryable_failure',
  attempts: 0,
  retryable: terminalState === 'unavailable' || terminalState === 'timeout',
});

const mergeReasons = (
  policyReasons: MediaModerationReasonCode[],
  failures: FailedProviderRun[],
): MediaModerationReasonCode[] =>
  [
    ...new Set([...policyReasons, ...failures.map((item) => item.reasonCode)]),
  ].slice(0, 16);

const finalDecision = (
  policyDecision: MediaModerationDecision,
  failures: FailedProviderRun[],
): MediaModerationDecision =>
  policyDecision === 'reject'
    ? 'reject'
    : failures.length > 0
      ? 'review_required'
      : policyDecision;

export class SocialMediaModerationWorker {
  private readonly maxProviderAttempts: number;
  private readonly providerTimeoutMs: number;
  private readonly leaseMs: number;
  private readonly now: () => Date;

  constructor(
    private readonly store: SocialMediaModerationStore,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly normalizer: SocialMediaImageNormalizer,
    private readonly classifierProvider: MediaClassifierProvider,
    private readonly ocrProvider: MediaOcrProvider,
    private readonly textModerator: MediaOcrTextModerator,
    options: SocialMediaModerationWorkerOptions = {},
  ) {
    this.maxProviderAttempts = Math.min(
      3,
      Math.max(1, options.maxProviderAttempts ?? 2),
    );
    this.providerTimeoutMs = Math.min(
      30_000,
      Math.max(500, options.providerTimeoutMs ?? 8_000),
    );
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    if (this.leaseMs < MIN_LEASE_MS || this.leaseMs > MAX_LEASE_MS) {
      throw new Error('Media moderation lease is outside bounded limits');
    }
    this.now = options.now ?? (() => new Date());
  }

  async processOwnedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const existing = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (existing.mediaModerationDecision !== null) return existing;
    if (existing.state !== 'quarantined') {
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_NOT_READY',
        'Social media asset is not ready for moderation',
      );
    }

    const source = requireValidatedSource(existing);
    const startedAt = this.now();
    const processingToken = randomUUID();
    const claimed = await this.store.claimOwned({
      assetId,
      userId,
      expectedStateVersion: existing.stateVersion,
      processingToken,
      leaseExpiresAt: new Date(startedAt.getTime() + this.leaseMs),
      now: startedAt,
    });
    if (!claimed) {
      const replay = requireOwnedRow(
        await this.store.getOwnedById(userId, assetId),
      );
      if (replay.mediaModerationDecision !== null) return replay;
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_STALE_RESULT',
        'Social media asset was claimed by another worker',
      );
    }

    try {
      return await this.processClaimed(claimed, processingToken, source);
    } catch (error) {
      if (
        error instanceof SocialMediaModerationWorkerError &&
        error.code === 'SOCIAL_MEDIA_MODERATION_STALE_RESULT'
      ) {
        throw error;
      }
      const failed = await this.store.failOwned({
        assetId,
        userId,
        expectedStateVersion: claimed.stateVersion,
        processingToken,
        now: this.now(),
      });
      if (!failed) {
        throw new SocialMediaModerationWorkerError(
          'SOCIAL_MEDIA_MODERATION_STALE_RESULT',
          'Stale worker could not record processing failure',
        );
      }
      if (error instanceof SocialMediaModerationWorkerError) throw error;
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_PROCESSING_FAILED',
        'Private media normalization or moderation failed',
      );
    }
  }

  async processReadyBatch(limit = 25): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      throw new Error('Media moderation batch limit is invalid');
    }
    const rows = await this.store.listReady(limit);
    let processed = 0;
    for (const row of rows) {
      try {
        await this.processOwnedAsset(row.userId, row.id);
        processed += 1;
      } catch (error) {
        if (
          error instanceof SocialMediaModerationWorkerError &&
          error.code === 'SOCIAL_MEDIA_MODERATION_STALE_RESULT'
        ) {
          continue;
        }
        throw error;
      }
    }
    return processed;
  }

  async recoverExpiredProcessing(limit = 25): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      throw new Error('Media moderation recovery batch limit is invalid');
    }
    const now = this.now();
    const rows = await this.store.listExpiredProcessing(now, limit);
    let recovered = 0;
    for (const row of rows) {
      if (await this.store.recoverExpired(row, now)) recovered += 1;
    }
    return recovered;
  }

  private async processClaimed(
    row: SocialMediaAssetRow,
    processingToken: string,
    source: ReturnType<typeof requireValidatedSource>,
  ): Promise<SocialMediaAssetRow> {
    const stored = await this.readSource(source);
    const normalized = await this.normalizer.normalize({
      ownerId: row.userId,
      assetId: row.id,
      mediaType: source.mediaType,
      body: stored.body,
    });
    await this.writeMaster(normalized.master.objectKey, normalized.body);

    const providerInput = {
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      policyVersion: MEDIA_MODERATION_POLICY_VERSION,
      assetType: row.assetType,
      image: normalized.body,
      mimeType: 'image/jpeg' as const,
      width: normalized.master.width,
      height: normalized.master.height,
    };
    const runnerOptions = {
      maxAttempts: this.maxProviderAttempts,
      timeoutMs: this.providerTimeoutMs,
    };
    const classifierRun = await runMediaClassifier(
      this.classifierProvider,
      { ...providerInput, parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION },
      runnerOptions,
    );
    const ocrRun = await runMediaOcr(
      this.ocrProvider,
      {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_OCR_PARSER_VERSION,
        image: normalized.body,
        mimeType: 'image/jpeg',
        width: normalized.master.width,
        height: normalized.master.height,
      },
      runnerOptions,
    );

    const failures = [classifierRun, ocrRun].filter(
      (run): run is FailedProviderRun => run.status === 'failed',
    );
    const classifier: MediaClassifierOutput =
      classifierRun.status === 'completed'
        ? classifierRun.output
        : emptyMediaClassifierOutput();
    const moderatedOcr =
      ocrRun.status === 'completed'
        ? await this.textModerator.moderateText({
            userId: row.userId,
            surface: 'media_ocr',
            submissionKey: `${row.id}:${normalized.master.sha256}:ocr-v1`,
            text: ocrRun.output.text,
          })
        : {
            normalizedText: '',
            outcome: syntheticOcrOutcome(
              ocrRun.failureCode === 'ocr_unavailable'
                ? 'unavailable'
                : ocrRun.failureCode === 'ocr_timeout'
                  ? 'timeout'
                  : ocrRun.failureCode === 'ocr_invalid_result'
                    ? 'invalid_result'
                    : 'failed',
            ),
          };
    const policy = decideMediaModeration({
      classifier,
      ocrOutcome: moderatedOcr.outcome,
    });
    const decision = finalDecision(policy.decision, failures);
    const completed = await this.store.completeOwned({
      assetId: row.id,
      userId: row.userId,
      expectedStateVersion: row.stateVersion,
      processingToken,
      master: normalized.master,
      classifier,
      classifierProviderIdentifier: classifierRun.providerIdentifier,
      classifierModelIdentifier: classifierRun.modelIdentifier,
      ocrProviderIdentifier: ocrRun.providerIdentifier,
      ocrModelIdentifier: ocrRun.modelIdentifier,
      ocrTextHash:
        ocrRun.status === 'completed' ? moderatedOcr.outcome.contentHash : null,
      ocrTextLength:
        ocrRun.status === 'completed'
          ? moderatedOcr.normalizedText.length
          : null,
      ocrModerationDecision:
        ocrRun.status === 'completed' ? moderatedOcr.outcome.decision : null,
      ocrModerationReasonCodes:
        ocrRun.status === 'completed' ? moderatedOcr.outcome.reasonCodes : [],
      decision,
      reasonCodes: mergeReasons(policy.reasonCodes, failures),
      failureCode: failures[0]?.failureCode ?? null,
      attempts: classifierRun.attempts + ocrRun.attempts,
      latencyMs: Math.min(240_000, classifierRun.latencyMs + ocrRun.latencyMs),
      now: this.now(),
    });
    if (!completed) {
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_STALE_RESULT',
        'Media moderation result was produced by a stale worker',
      );
    }
    return completed;
  }

  private async readSource(source: ReturnType<typeof requireValidatedSource>) {
    try {
      const stored = await this.storage.getPrivateObject(
        source.objectKey,
        source.byteSize,
      );
      if (
        !stored ||
        stored.metadata.contentLength !== source.byteSize ||
        stored.metadata.contentType !== source.mediaType ||
        createHash('sha256').update(stored.body).digest('hex') !== source.sha256
      ) {
        throw new Error('Private source metadata mismatch');
      }
      return stored;
    } catch {
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_STORAGE_UNAVAILABLE',
        'Authoritative private media source could not be read',
      );
    }
  }

  private async writeMaster(objectKey: string, body: Buffer): Promise<void> {
    try {
      await this.storage.putPrivateObject({
        objectKey,
        contentType: 'image/jpeg',
        body,
        createdAt: this.now(),
      });
    } catch {
      throw new SocialMediaModerationWorkerError(
        'SOCIAL_MEDIA_MODERATION_STORAGE_UNAVAILABLE',
        'Private normalized moderation master could not be stored',
      );
    }
  }
}
