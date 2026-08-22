import type { Database } from '../../db/client.js';
import type { RepositoryDb } from '../../db/repository.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import type {
  SocialModerationHideReason,
  SocialModerationRestoreReason,
  SocialModerationRestrictionRow,
  SocialModerationRestrictionTargetType,
} from '../../schema/social-moderation-restrictions.js';

export type SocialModerationRestrictionDto = {
  reportId: string;
  targetType: SocialModerationRestrictionTargetType;
  active: boolean;
  hiddenReason: SocialModerationHideReason;
  hiddenAt: string;
  restoreReason: SocialModerationRestoreReason | null;
  restoredAt: string | null;
};

export type ApplySocialModerationRestrictionInput =
  | {
      reportId: string;
      action: 'hide';
      operatorId: string;
      reason: SocialModerationHideReason;
    }
  | {
      reportId: string;
      action: 'restore';
      operatorId: string;
      reason: SocialModerationRestoreReason;
    };

export type SocialModerationRestrictionServiceErrorCode =
  | 'SOCIAL_MODERATION_RESTRICTION_CONFLICT'
  | 'SOCIAL_MODERATION_RESTRICTION_INVALID_INPUT'
  | 'SOCIAL_MODERATION_RESTRICTION_INVALID_REPORT_STATUS'
  | 'SOCIAL_MODERATION_RESTRICTION_NOT_FOUND'
  | 'SOCIAL_MODERATION_RESTRICTION_TARGET_NOT_FOUND';

export class SocialModerationRestrictionServiceError extends Error {
  constructor(readonly code: SocialModerationRestrictionServiceErrorCode) {
    super(code);
    this.name = 'SocialModerationRestrictionServiceError';
  }
}

export type SocialModerationRestrictionAudit = {
  db: RepositoryDb;
  reportId: string;
  action: 'hide' | 'restore';
  reason: SocialModerationHideReason | SocialModerationRestoreReason;
  targetType: SocialModerationRestrictionTargetType;
  duplicate: boolean;
};

export type SocialModerationRestrictionServiceOptions = {
  onApply?: (event: SocialModerationRestrictionAudit) => Promise<void>;
};

export type SocialModerationRestrictionService = {
  apply(
    input: ApplySocialModerationRestrictionInput,
  ): Promise<SocialModerationRestrictionDto>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPERATOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/;

const invalidInput = (): never => {
  throw new SocialModerationRestrictionServiceError(
    'SOCIAL_MODERATION_RESTRICTION_INVALID_INPUT',
  );
};

const toDto = (
  reportId: string,
  row: SocialModerationRestrictionRow,
): SocialModerationRestrictionDto => ({
  reportId,
  targetType: row.targetType,
  active: row.active,
  hiddenReason: row.hiddenReason,
  hiddenAt: row.hiddenAt.toISOString(),
  restoreReason: row.restoreReason,
  restoredAt: row.restoredAt?.toISOString() ?? null,
});

const buildTargetKey = (target: {
  targetType: SocialModerationRestrictionTargetType;
  targetUserId: string;
  postId: string | null;
  commentId: string | null;
}): string => {
  if (target.targetType === 'profile') {
    return `profile:${target.targetUserId}`;
  }
  if (target.targetType === 'workout_post' && target.postId) {
    return `workout_post:${target.postId}`;
  }
  if (
    target.targetType === 'workout_comment' &&
    target.postId &&
    target.commentId
  ) {
    return `workout_comment:${target.postId}:${target.commentId}`;
  }
  return invalidInput();
};

const requireTargetExists = async (
  repositories: ReturnType<typeof createRepositoryLayer>,
  target: {
    targetType: SocialModerationRestrictionTargetType;
    targetUserId: string;
    postId: string | null;
    commentId: string | null;
  },
): Promise<void> => {
  if (target.targetType === 'profile') {
    if (
      !(await repositories.socialProfiles.getByUserIdIncludingRestricted(
        target.targetUserId,
      ))
    ) {
      throw new SocialModerationRestrictionServiceError(
        'SOCIAL_MODERATION_RESTRICTION_TARGET_NOT_FOUND',
      );
    }
    return;
  }
  if (target.targetType === 'workout_post' && target.postId) {
    if (
      !(await repositories.socialReports.getWorkoutPostTarget(target.postId))
    ) {
      throw new SocialModerationRestrictionServiceError(
        'SOCIAL_MODERATION_RESTRICTION_TARGET_NOT_FOUND',
      );
    }
    return;
  }
  if (
    target.targetType === 'workout_comment' &&
    target.postId &&
    target.commentId
  ) {
    if (
      !(await repositories.socialReports.getWorkoutCommentTarget(
        target.postId,
        target.commentId,
      ))
    ) {
      throw new SocialModerationRestrictionServiceError(
        'SOCIAL_MODERATION_RESTRICTION_TARGET_NOT_FOUND',
      );
    }
    return;
  }
  return invalidInput();
};

export const createSocialModerationRestrictionService = (
  db: Database,
  options: SocialModerationRestrictionServiceOptions = {},
): SocialModerationRestrictionService => {
  const repositories = createRepositoryLayer(db);

  return {
    async apply(input) {
      if (
        !UUID_PATTERN.test(input.reportId) ||
        !OPERATOR_PATTERN.test(input.operatorId)
      ) {
        return invalidInput();
      }

      return repositories.runInTransaction(async (transaction) => {
        const target = await transaction.socialModeration.getRestrictionTarget(
          input.reportId,
        );
        if (!target) {
          throw new SocialModerationRestrictionServiceError(
            'SOCIAL_MODERATION_RESTRICTION_NOT_FOUND',
          );
        }
        const targetKey = buildTargetKey(target);

        if (input.action === 'hide') {
          if (target.status !== 'actioned') {
            throw new SocialModerationRestrictionServiceError(
              'SOCIAL_MODERATION_RESTRICTION_INVALID_REPORT_STATUS',
            );
          }
          const existing =
            await transaction.socialModerationRestrictions.getByTargetKey(
              targetKey,
            );
          if (existing?.active) {
            await options.onApply?.({
              db: transaction.db,
              reportId: input.reportId,
              action: input.action,
              reason: input.reason,
              targetType: target.targetType,
              duplicate: true,
            });
            return toDto(input.reportId, existing);
          }
          await requireTargetExists(transaction, target);

          const hidden = existing
            ? await transaction.socialModerationRestrictions.reactivateIfInactive(
                targetKey,
                input.reportId,
                input.operatorId,
                input.reason,
              )
            : await transaction.socialModerationRestrictions.create({
                targetType: target.targetType,
                targetUserId: target.targetUserId,
                postId: target.postId,
                commentId: target.commentId,
                sourceReportId: input.reportId,
                targetKey,
                operatorId: input.operatorId,
                reason: input.reason,
              });
          if (!hidden) {
            const raced =
              await transaction.socialModerationRestrictions.getByTargetKey(
                targetKey,
              );
            if (raced?.active) {
              await options.onApply?.({
                db: transaction.db,
                reportId: input.reportId,
                action: input.action,
                reason: input.reason,
                targetType: target.targetType,
                duplicate: true,
              });
              return toDto(input.reportId, raced);
            }
            throw new SocialModerationRestrictionServiceError(
              'SOCIAL_MODERATION_RESTRICTION_CONFLICT',
            );
          }
          await transaction.socialModerationRestrictions.appendAction({
            restrictionId: hidden.id,
            sourceReportId: input.reportId,
            operatorId: input.operatorId,
            action: 'hide',
            reasonCode: input.reason,
          });
          await options.onApply?.({
            db: transaction.db,
            reportId: input.reportId,
            action: input.action,
            reason: input.reason,
            targetType: target.targetType,
            duplicate: false,
          });
          return toDto(input.reportId, hidden);
        }

        if (target.status !== 'reviewing' && target.status !== 'dismissed') {
          throw new SocialModerationRestrictionServiceError(
            'SOCIAL_MODERATION_RESTRICTION_INVALID_REPORT_STATUS',
          );
        }
        const existing =
          await transaction.socialModerationRestrictions.getByTargetKey(
            targetKey,
          );
        if (!existing) {
          throw new SocialModerationRestrictionServiceError(
            'SOCIAL_MODERATION_RESTRICTION_NOT_FOUND',
          );
        }
        if (!existing.active) {
          await options.onApply?.({
            db: transaction.db,
            reportId: input.reportId,
            action: input.action,
            reason: input.reason,
            targetType: target.targetType,
            duplicate: true,
          });
          return toDto(input.reportId, existing);
        }

        const restored =
          await transaction.socialModerationRestrictions.restoreIfActive(
            targetKey,
            input.operatorId,
            input.reason,
          );
        if (!restored) {
          throw new SocialModerationRestrictionServiceError(
            'SOCIAL_MODERATION_RESTRICTION_CONFLICT',
          );
        }
        await transaction.socialModerationRestrictions.appendAction({
          restrictionId: restored.id,
          sourceReportId: input.reportId,
          operatorId: input.operatorId,
          action: 'restore',
          reasonCode: input.reason,
        });
        await options.onApply?.({
          db: transaction.db,
          reportId: input.reportId,
          action: input.action,
          reason: input.reason,
          targetType: target.targetType,
          duplicate: false,
        });
        return toDto(input.reportId, restored);
      });
    },
  };
};
