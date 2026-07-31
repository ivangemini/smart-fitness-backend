import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import type { SocialReportReasonCode } from '../../schema/social-reports.js';

export const SOCIAL_REPORT_RECEIPT_SCHEMA_VERSION = 1 as const;

export type SocialReportReceiptDto = {
  schemaVersion: typeof SOCIAL_REPORT_RECEIPT_SCHEMA_VERSION;
  received: true;
};

export type SocialReportServiceErrorCode =
  | 'SOCIAL_REPORT_SELF_NOT_ALLOWED'
  | 'SOCIAL_REPORT_TARGET_NOT_FOUND';

export class SocialReportServiceError extends Error {
  constructor(readonly code: SocialReportServiceErrorCode) {
    super(code);
    this.name = 'SocialReportServiceError';
  }
}

export type SocialReportService = {
  reportProfile(
    reporterUserId: string,
    username: string,
    reason: SocialReportReasonCode,
  ): Promise<SocialReportReceiptDto>;
  reportWorkoutPost(
    reporterUserId: string,
    postId: string,
    reason: SocialReportReasonCode,
  ): Promise<SocialReportReceiptDto>;
  reportWorkoutComment(
    reporterUserId: string,
    postId: string,
    commentId: string,
    reason: SocialReportReasonCode,
  ): Promise<SocialReportReceiptDto>;
};

const receipt = (): SocialReportReceiptDto => ({
  schemaVersion: SOCIAL_REPORT_RECEIPT_SCHEMA_VERSION,
  received: true,
});

const targetNotFound = (): never => {
  throw new SocialReportServiceError('SOCIAL_REPORT_TARGET_NOT_FOUND');
};

const assertNotSelf = (
  reporterUserId: string,
  targetUserId: string,
): void => {
  if (reporterUserId === targetUserId) {
    throw new SocialReportServiceError('SOCIAL_REPORT_SELF_NOT_ALLOWED');
  }
};

const loadTargetProfile = async (
  repositories: RepositoryLayer,
  targetUserId: string,
): Promise<SocialProfileRow> => {
  const profile = await repositories.socialProfiles.getByUserId(targetUserId);
  if (!profile) return targetNotFound();
  return profile;
};

const assertProfileTargetAvailable = async (
  repositories: RepositoryLayer,
  reporterUserId: string,
  target: SocialProfileRow,
): Promise<void> => {
  assertNotSelf(reporterUserId, target.userId);
  const relationship = await repositories.socialGraph.getRelationship(
    reporterUserId,
    target.userId,
  );
  if (relationship.blockedByViewer || relationship.blocksViewer) {
    return targetNotFound();
  }
  if (
    target.visibility === 'private' &&
    !relationship.following &&
    !relationship.incomingRequest
  ) {
    return targetNotFound();
  }
};

const assertContentTargetAvailable = async (
  repositories: RepositoryLayer,
  reporterUserId: string,
  targetUserId: string,
): Promise<void> => {
  assertNotSelf(reporterUserId, targetUserId);
  const target = await loadTargetProfile(repositories, targetUserId);
  const relationship = await repositories.socialGraph.getRelationship(
    reporterUserId,
    target.userId,
  );
  if (
    relationship.blockedByViewer ||
    relationship.blocksViewer ||
    (target.visibility === 'private' && !relationship.following)
  ) {
    return targetNotFound();
  }
};

export const createSocialReportService = (
  db: Database,
): SocialReportService => {
  const repositories = createRepositoryLayer(db);

  return {
    async reportProfile(reporterUserId, username, reason) {
      const target = await repositories.socialProfiles.getByUsername(username);
      if (!target) return targetNotFound();
      await assertProfileTargetAvailable(
        repositories,
        reporterUserId,
        target,
      );
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'profile',
        targetUserId: target.userId,
        reason,
        dedupeKey: `profile:${target.userId}`,
      });
      return receipt();
    },

    async reportWorkoutPost(reporterUserId, postId, reason) {
      const target = await repositories.socialReports.getWorkoutPostTarget(postId);
      if (!target) return targetNotFound();
      await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        target.targetUserId,
      );
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'workout_post',
        targetUserId: target.targetUserId,
        postId,
        reason,
        dedupeKey: `workout_post:${postId}`,
      });
      return receipt();
    },

    async reportWorkoutComment(
      reporterUserId,
      postId,
      commentId,
      reason,
    ) {
      const postTarget =
        await repositories.socialReports.getWorkoutPostTarget(postId);
      if (!postTarget) return targetNotFound();
      await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        postTarget.targetUserId,
      );

      const target = await repositories.socialReports.getWorkoutCommentTarget(
        postId,
        commentId,
      );
      if (!target) return targetNotFound();
      await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        target.targetUserId,
      );
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'workout_comment',
        targetUserId: target.targetUserId,
        postId,
        commentId,
        reason,
        dedupeKey: `workout_comment:${postId}:${commentId}`,
      });
      return receipt();
    },
  };
};
