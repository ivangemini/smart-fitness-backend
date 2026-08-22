import type { Database } from '../../db/client.js';
import type { RepositoryDb } from '../../db/repository.js';
import {
  createRepositoryLayer,
  type SocialModerationQueueItem,
} from '../../repositories/index.js';
import type {
  SocialModerationAction,
  SocialModerationReasonCode,
} from '../../schema/social-moderation-actions.js';
import {
  SOCIAL_REPORT_STATUSES,
  type SocialReportStatus,
  type SocialReportTargetSnapshotV1,
  type SocialReportTargetType,
} from '../../schema/social-reports.js';

export type SocialModerationQueueItemDto = {
  id: string;
  targetType: SocialReportTargetType;
  reason: string;
  status: SocialReportStatus;
  targetSnapshot: SocialReportTargetSnapshotV1;
  createdAt: string;
  updatedAt: string;
};

export type TransitionSocialReportInput = {
  reportId: string;
  toStatus: SocialReportStatus;
  operatorId: string;
  reasonCode: SocialModerationReasonCode;
};

export type SocialModerationServiceErrorCode =
  | 'SOCIAL_MODERATION_CONFLICT'
  | 'SOCIAL_MODERATION_INVALID_INPUT'
  | 'SOCIAL_MODERATION_INVALID_TRANSITION'
  | 'SOCIAL_MODERATION_REPORT_NOT_FOUND';

export class SocialModerationServiceError extends Error {
  constructor(readonly code: SocialModerationServiceErrorCode) {
    super(code);
    this.name = 'SocialModerationServiceError';
  }
}

export type SocialModerationTransitionAudit = {
  db: RepositoryDb;
  reportId: string;
  action: SocialModerationAction;
  fromStatus: SocialReportStatus;
  toStatus: SocialReportStatus;
  reasonCode: SocialModerationReasonCode;
};

export type SocialModerationServiceOptions = {
  onTransition?: (event: SocialModerationTransitionAudit) => Promise<void>;
};

export type SocialModerationService = {
  listReports(
    status: SocialReportStatus,
    limit: number,
  ): Promise<SocialModerationQueueItemDto[]>;
  transitionReport(
    input: TransitionSocialReportInput,
  ): Promise<SocialModerationQueueItemDto>;
};

type TransitionRule = {
  action: SocialModerationAction;
  reasons: readonly SocialModerationReasonCode[];
};

const REPORT_STATUSES = new Set<string>(SOCIAL_REPORT_STATUSES);
const OPERATOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const toDto = (
  row: SocialModerationQueueItem,
): SocialModerationQueueItemDto => ({
  id: row.id,
  targetType: row.targetType,
  reason: row.reason,
  status: row.status,
  targetSnapshot: row.targetSnapshot,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const invalidInput = (): never => {
  throw new SocialModerationServiceError('SOCIAL_MODERATION_INVALID_INPUT');
};

const requireStatus = (value: string): SocialReportStatus =>
  REPORT_STATUSES.has(value) ? (value as SocialReportStatus) : invalidInput();

const getTransitionRule = (
  fromStatus: SocialReportStatus,
  toStatus: SocialReportStatus,
): TransitionRule => {
  if (fromStatus === 'received' && toStatus === 'reviewing') {
    return { action: 'claim', reasons: ['triage'] };
  }
  if (fromStatus === 'reviewing' && toStatus === 'actioned') {
    return { action: 'resolve_actioned', reasons: ['policy_violation'] };
  }
  if (fromStatus === 'reviewing' && toStatus === 'dismissed') {
    return {
      action: 'resolve_dismissed',
      reasons: ['no_violation', 'duplicate', 'insufficient_evidence', 'other'],
    };
  }
  if (
    (fromStatus === 'actioned' || fromStatus === 'dismissed') &&
    toStatus === 'reviewing'
  ) {
    return { action: 'reopen', reasons: ['reopened'] };
  }
  throw new SocialModerationServiceError(
    'SOCIAL_MODERATION_INVALID_TRANSITION',
  );
};

export const createSocialModerationService = (
  db: Database,
  options: SocialModerationServiceOptions = {},
): SocialModerationService => {
  const repositories = createRepositoryLayer(db);

  return {
    async listReports(status, limit) {
      const normalizedStatus = requireStatus(status);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return invalidInput();
      }
      const rows = await repositories.socialModeration.listReports(
        normalizedStatus,
        limit,
      );
      return rows.map(toDto);
    },

    async transitionReport(input) {
      if (
        !UUID_PATTERN.test(input.reportId) ||
        !OPERATOR_PATTERN.test(input.operatorId)
      ) {
        return invalidInput();
      }
      const toStatus = requireStatus(input.toStatus);

      return repositories.runInTransaction(async (transaction) => {
        const current = await transaction.socialModeration.getReport(
          input.reportId,
        );
        if (!current) {
          throw new SocialModerationServiceError(
            'SOCIAL_MODERATION_REPORT_NOT_FOUND',
          );
        }
        const rule = getTransitionRule(current.status, toStatus);
        if (!rule.reasons.includes(input.reasonCode)) {
          throw new SocialModerationServiceError(
            'SOCIAL_MODERATION_INVALID_TRANSITION',
          );
        }

        const updated =
          await transaction.socialModeration.updateStatusIfCurrent(
            current.id,
            current.status,
            toStatus,
          );
        if (!updated) {
          throw new SocialModerationServiceError('SOCIAL_MODERATION_CONFLICT');
        }
        await transaction.socialModeration.createAction({
          reportId: current.id,
          operatorId: input.operatorId,
          action: rule.action,
          fromStatus: current.status,
          toStatus,
          reasonCode: input.reasonCode,
        });

        const result = await transaction.socialModeration.getReport(current.id);
        if (!result) {
          throw new SocialModerationServiceError(
            'SOCIAL_MODERATION_REPORT_NOT_FOUND',
          );
        }
        await options.onTransition?.({
          db: transaction.db,
          reportId: current.id,
          action: rule.action,
          fromStatus: current.status,
          toStatus,
          reasonCode: input.reasonCode,
        });
        return toDto(result);
      });
    },
  };
};
