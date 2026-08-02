import { createHash } from 'node:crypto';

import type { Database } from '../../db/client.js';
import {
  assertPrivateModerationMasterObjectKey,
  type PrivateObjectStorageProvider,
  type PrivateStoredObject,
} from '../../modules/object-storage/index.js';
import {
  createRepositoryLayer,
  type SocialMediaReviewRepository,
} from '../../repositories/index.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const MAX_REVIEW_EVIDENCE_BYTES = 8 * 1024 * 1024;
const OPERATOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ExportSocialMediaReviewEvidenceInput = {
  assetId: string;
  expectedStateVersion: number;
  operatorId: string;
};

export type SocialMediaReviewEvidenceExport = {
  schemaVersion: 1;
  assetId: string;
  stateVersion: number;
  contentType: 'image/jpeg';
  contentLength: number;
  sha256: string;
  exportedAt: string;
  body: Buffer;
};

export type SocialMediaReviewEvidenceServiceErrorCode =
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_CONFLICT'
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_INTEGRITY_FAILED'
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_INVALID_INPUT'
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_MISSING'
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_NOT_FOUND'
  | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_UNAVAILABLE';

export class SocialMediaReviewEvidenceServiceError extends Error {
  constructor(readonly code: SocialMediaReviewEvidenceServiceErrorCode) {
    super(code);
    this.name = 'SocialMediaReviewEvidenceServiceError';
  }
}

export type SocialMediaReviewEvidenceStore = Pick<
  SocialMediaReviewRepository,
  | 'getReviewRequired'
  | 'getReviewRequiredForUpdate'
  | 'createEvidenceExport'
>;

export type SocialMediaReviewEvidenceReader = Pick<
  PrivateObjectStorageProvider,
  'getPrivateObject'
>;

const invalidInput = (): never => {
  throw new SocialMediaReviewEvidenceServiceError(
    'SOCIAL_MEDIA_REVIEW_EVIDENCE_INVALID_INPUT',
  );
};

const getEvidenceMetadata = (row: SocialMediaAssetRow) => {
  const objectKey = row.normalizedMasterObjectKey;
  const contentLength = row.normalizedByteSize;
  const sha256 = row.normalizedSha256;
  if (
    !objectKey ||
    row.normalizedMediaType !== 'image/jpeg' ||
    contentLength === null ||
    !Number.isSafeInteger(contentLength) ||
    contentLength < 1 ||
    contentLength > MAX_REVIEW_EVIDENCE_BYTES ||
    !sha256 ||
    !/^[0-9a-f]{64}$/.test(sha256) ||
    row.originCleanupAt !== null ||
    row.publicDescriptor !== null
  ) {
    throw new SocialMediaReviewEvidenceServiceError(
      'SOCIAL_MEDIA_REVIEW_EVIDENCE_INTEGRITY_FAILED',
    );
  }
  try {
    assertPrivateModerationMasterObjectKey(objectKey);
  } catch {
    throw new SocialMediaReviewEvidenceServiceError(
      'SOCIAL_MEDIA_REVIEW_EVIDENCE_INTEGRITY_FAILED',
    );
  }
  return { objectKey, contentLength, sha256 };
};

const matchesCurrentEvidence = (
  current: SocialMediaAssetRow,
  expected: ReturnType<typeof getEvidenceMetadata>,
  expectedStateVersion: number,
): boolean =>
  current.stateVersion === expectedStateVersion &&
  current.normalizedMasterObjectKey === expected.objectKey &&
  current.normalizedByteSize === expected.contentLength &&
  current.normalizedSha256 === expected.sha256 &&
  current.normalizedMediaType === 'image/jpeg' &&
  current.originCleanupAt === null &&
  current.publicDescriptor === null;

export class SocialMediaReviewEvidenceService {
  constructor(
    private readonly store: SocialMediaReviewEvidenceStore,
    private readonly runInTransaction: <T>(
      operation: (store: SocialMediaReviewEvidenceStore) => Promise<T>,
    ) => Promise<T>,
    private readonly reader: SocialMediaReviewEvidenceReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async export(
    input: ExportSocialMediaReviewEvidenceInput,
  ): Promise<SocialMediaReviewEvidenceExport> {
    if (
      !UUID_PATTERN.test(input.assetId) ||
      !Number.isSafeInteger(input.expectedStateVersion) ||
      input.expectedStateVersion < 1 ||
      !OPERATOR_PATTERN.test(input.operatorId)
    ) {
      return invalidInput();
    }

    const current = await this.store.getReviewRequired(input.assetId);
    if (!current) {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_NOT_FOUND',
      );
    }
    if (current.stateVersion !== input.expectedStateVersion) {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_CONFLICT',
      );
    }
    const expected = getEvidenceMetadata(current);

    let stored: PrivateStoredObject | null;
    try {
      stored = await this.reader.getPrivateObject(
        expected.objectKey,
        MAX_REVIEW_EVIDENCE_BYTES,
      );
    } catch {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_UNAVAILABLE',
      );
    }
    if (!stored) {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_MISSING',
      );
    }
    const actualSha256 = createHash('sha256').update(stored.body).digest('hex');
    if (
      stored.metadata.objectKey !== expected.objectKey ||
      stored.metadata.contentType !== 'image/jpeg' ||
      stored.metadata.contentLength !== expected.contentLength ||
      stored.body.length !== expected.contentLength ||
      actualSha256 !== expected.sha256
    ) {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_INTEGRITY_FAILED',
      );
    }

    const exportedAt = this.now();
    await this.runInTransaction(async (store) => {
      const locked = await store.getReviewRequiredForUpdate(input.assetId);
      if (
        !locked ||
        !matchesCurrentEvidence(
          locked,
          expected,
          input.expectedStateVersion,
        )
      ) {
        throw new SocialMediaReviewEvidenceServiceError(
          'SOCIAL_MEDIA_REVIEW_EVIDENCE_CONFLICT',
        );
      }
      await store.createEvidenceExport({
        assetId: input.assetId,
        operatorId: input.operatorId,
        stateVersion: input.expectedStateVersion,
        sha256: expected.sha256,
        contentLength: expected.contentLength,
        now: exportedAt,
      });
    });

    return {
      schemaVersion: 1,
      assetId: input.assetId,
      stateVersion: input.expectedStateVersion,
      contentType: 'image/jpeg',
      contentLength: expected.contentLength,
      sha256: expected.sha256,
      exportedAt: exportedAt.toISOString(),
      body: Buffer.from(stored.body),
    };
  }
}

export const createSocialMediaReviewEvidenceService = (
  db: Database,
  reader: SocialMediaReviewEvidenceReader,
): SocialMediaReviewEvidenceService => {
  const repositories = createRepositoryLayer(db);
  return new SocialMediaReviewEvidenceService(
    repositories.socialMediaReviews,
    (operation) =>
      repositories.runInTransaction((transaction) =>
        operation(transaction.socialMediaReviews),
      ),
    reader,
  );
};
