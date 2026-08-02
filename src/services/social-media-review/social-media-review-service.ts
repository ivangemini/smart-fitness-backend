import type { Database } from '../../db/client.js';
import type {
  SocialMediaAssetType,
  SocialMediaState,
} from '../../modules/social-media/contracts.js';
import {
  createRepositoryLayer,
  type SocialMediaReviewRepository,
} from '../../repositories/index.js';
import type { SocialMediaAppealRow } from '../../schema/social-media-appeals.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type {
  SocialMediaReviewAction,
  SocialMediaReviewReasonCode,
} from '../../schema/social-media-review-actions.js';

export type SocialMediaReviewAppealDto = {
  schemaVersion: 1;
  appealId: string;
  reasonCode: SocialMediaAppealRow['reasonCode'];
  statement: string | null;
  submittedAt: string;
};

export type SocialMediaReviewQueueItemDto = {
  schemaVersion: 1;
  assetId: string;
  assetType: SocialMediaAssetType;
  state: SocialMediaState;
  stateVersion: number;
  manualReviewDecision: 'allow' | 'reject' | null;
  normalizedWidth: number;
  normalizedHeight: number;
  mediaClassifierSignals: SocialMediaAssetRow['mediaClassifierSignals'];
  mediaFitnessContexts: SocialMediaAssetRow['mediaFitnessContexts'];
  mediaRiskContexts: SocialMediaAssetRow['mediaRiskContexts'];
  ocrModerationDecision: SocialMediaAssetRow['ocrModerationDecision'];
  ocrModerationReasonCodes: SocialMediaAssetRow['ocrModerationReasonCodes'];
  mediaModerationReasonCodes: SocialMediaAssetRow['mediaModerationReasonCodes'];
  appeal: SocialMediaReviewAppealDto | null;
  reviewRequiredAt: string;
  createdAt: string;
};

export type DecideSocialMediaReviewInput = {
  assetId: string;
  expectedStateVersion: number;
  action: SocialMediaReviewAction;
  operatorId: string;
  reasonCode: SocialMediaReviewReasonCode;
};

export type SocialMediaReviewServiceErrorCode =
  | 'SOCIAL_MEDIA_REVIEW_CONFLICT'
  | 'SOCIAL_MEDIA_REVIEW_INVALID_INPUT'
  | 'SOCIAL_MEDIA_REVIEW_INVALID_REASON'
  | 'SOCIAL_MEDIA_REVIEW_NOT_FOUND';

export class SocialMediaReviewServiceError extends Error {
  constructor(readonly code: SocialMediaReviewServiceErrorCode) {
    super(code);
    this.name = 'SocialMediaReviewServiceError';
  }
}

export type SocialMediaReviewStore = Pick<
  SocialMediaReviewRepository,
  | 'listReviewRequired'
  | 'getReviewRequired'
  | 'getPendingAppeal'
  | 'approveIfCurrent'
  | 'rejectIfCurrent'
  | 'resolvePendingAppeal'
  | 'createAction'
>;

const OPERATOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const APPROVE_REASONS = new Set<SocialMediaReviewReasonCode>([
  'fitness_context_allowed',
  'no_policy_violation',
]);
const REJECT_REASONS = new Set<SocialMediaReviewReasonCode>([
  'policy_violation_confirmed',
  'possible_minor_safety',
  'personal_data_exposure',
  'other_policy_violation',
]);

const invalidInput = (): never => {
  throw new SocialMediaReviewServiceError('SOCIAL_MEDIA_REVIEW_INVALID_INPUT');
};

const toDto = (
  row: SocialMediaAssetRow,
  appeal: SocialMediaAppealRow | null,
): SocialMediaReviewQueueItemDto => {
  if (
    row.normalizedWidth === null ||
    row.normalizedHeight === null ||
    row.reviewRequiredAt === null ||
    (row.appealPendingAt !== null && appeal === null)
  ) {
    throw new SocialMediaReviewServiceError(
      'SOCIAL_MEDIA_REVIEW_INVALID_INPUT',
    );
  }
  return {
    schemaVersion: 1,
    assetId: row.id,
    assetType: row.assetType,
    state: row.state,
    stateVersion: row.stateVersion,
    manualReviewDecision: row.manualReviewDecision,
    normalizedWidth: row.normalizedWidth,
    normalizedHeight: row.normalizedHeight,
    mediaClassifierSignals: row.mediaClassifierSignals,
    mediaFitnessContexts: row.mediaFitnessContexts,
    mediaRiskContexts: row.mediaRiskContexts,
    ocrModerationDecision: row.ocrModerationDecision,
    ocrModerationReasonCodes: row.ocrModerationReasonCodes,
    mediaModerationReasonCodes: row.mediaModerationReasonCodes,
    appeal: appeal
      ? {
          schemaVersion: 1,
          appealId: appeal.id,
          reasonCode: appeal.reasonCode,
          statement: appeal.statement,
          submittedAt: appeal.createdAt.toISOString(),
        }
      : null,
    reviewRequiredAt: row.reviewRequiredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
};

const assertReason = (
  action: SocialMediaReviewAction,
  reasonCode: SocialMediaReviewReasonCode,
): void => {
  const allowed = action === 'approve' ? APPROVE_REASONS : REJECT_REASONS;
  if (!allowed.has(reasonCode)) {
    throw new SocialMediaReviewServiceError(
      'SOCIAL_MEDIA_REVIEW_INVALID_REASON',
    );
  }
};

export class SocialMediaReviewService {
  constructor(
    private readonly store: SocialMediaReviewStore,
    private readonly runInTransaction: <T>(
      operation: (store: SocialMediaReviewStore) => Promise<T>,
    ) => Promise<T>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(limit = 25): Promise<SocialMediaReviewQueueItemDto[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return invalidInput();
    }
    const rows = await this.store.listReviewRequired(limit);
    return Promise.all(
      rows.map(async (row) =>
        toDto(row, await this.store.getPendingAppeal(row.id)),
      ),
    );
  }

  async decide(
    input: DecideSocialMediaReviewInput,
  ): Promise<SocialMediaReviewQueueItemDto> {
    if (
      !UUID_PATTERN.test(input.assetId) ||
      !Number.isSafeInteger(input.expectedStateVersion) ||
      input.expectedStateVersion < 1 ||
      !OPERATOR_PATTERN.test(input.operatorId)
    ) {
      return invalidInput();
    }
    assertReason(input.action, input.reasonCode);

    return this.runInTransaction(async (store) => {
      const current = await store.getReviewRequired(input.assetId);
      if (!current) {
        throw new SocialMediaReviewServiceError(
          'SOCIAL_MEDIA_REVIEW_NOT_FOUND',
        );
      }
      if (current.stateVersion !== input.expectedStateVersion) {
        throw new SocialMediaReviewServiceError('SOCIAL_MEDIA_REVIEW_CONFLICT');
      }
      const appeal = await store.getPendingAppeal(input.assetId);
      if (current.appealPendingAt !== null && appeal === null) {
        throw new SocialMediaReviewServiceError('SOCIAL_MEDIA_REVIEW_CONFLICT');
      }
      const now = this.now();
      const updated =
        input.action === 'approve'
          ? await store.approveIfCurrent(
              input.assetId,
              input.expectedStateVersion,
              now,
            )
          : await store.rejectIfCurrent(
              input.assetId,
              input.expectedStateVersion,
              now,
            );
      if (!updated) {
        throw new SocialMediaReviewServiceError('SOCIAL_MEDIA_REVIEW_CONFLICT');
      }
      if (appeal) {
        const resolved = await store.resolvePendingAppeal(
          input.assetId,
          input.action === 'approve' ? 'approved' : 'rejected',
          now,
        );
        if (!resolved) {
          throw new SocialMediaReviewServiceError(
            'SOCIAL_MEDIA_REVIEW_CONFLICT',
          );
        }
      }
      await store.createAction({
        assetId: input.assetId,
        operatorId: input.operatorId,
        action: input.action,
        reasonCode: input.reasonCode,
        fromStateVersion: input.expectedStateVersion,
        toStateVersion: updated.stateVersion,
        now,
      });
      return toDto(updated, null);
    });
  }
}

export const createSocialMediaReviewService = (
  db: Database,
): SocialMediaReviewService => {
  const repositories = createRepositoryLayer(db);
  return new SocialMediaReviewService(
    repositories.socialMediaReviews,
    (operation) =>
      repositories.runInTransaction((transaction) =>
        operation(transaction.socialMediaReviews),
      ),
  );
};
