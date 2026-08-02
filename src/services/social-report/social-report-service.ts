import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import {
  SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION,
  type SocialReportEvidenceAuthorV1,
  type SocialReportProfileTargetSnapshotV1,
  type SocialReportReasonCode,
  type SocialReportTargetSnapshotV1,
  type SocialReportWorkoutCommentTargetSnapshotV1,
  type SocialReportWorkoutPostTargetSnapshotV1,
} from '../../schema/social-reports.js';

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
): Promise<SocialProfileRow> => {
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
  return target;
};

const assertContentTargetAvailable = async (
  repositories: RepositoryLayer,
  reporterUserId: string,
  targetUserId: string,
): Promise<SocialProfileRow> => {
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
  return target;
};

const toEvidenceAuthor = (
  profile: SocialProfileRow,
): SocialReportEvidenceAuthorV1 => ({
  username: profile.username,
  displayName: profile.displayName,
});

const buildProfileSnapshot = (
  target: SocialProfileRow,
): SocialReportProfileTargetSnapshotV1 => ({
  schemaVersion: SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION,
  targetType: 'profile',
  profile: {
    ...toEvidenceAuthor(target),
    bio: target.bio,
    avatarUrl: target.avatarUrl,
    visibility: target.visibility,
    createdAt: target.createdAt.toISOString(),
    updatedAt: target.updatedAt.toISOString(),
  },
});

const assertSnapshotSize = <Snapshot extends SocialReportTargetSnapshotV1>(
  snapshot: Snapshot,
): Snapshot => {
  if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > 262_144) {
    return targetNotFound();
  }
  return snapshot;
};

export const createSocialReportService = (
  db: Database,
): SocialReportService => {
  const repositories = createRepositoryLayer(db);

  return {
    async reportProfile(reporterUserId, username, reason) {
      const loadedTarget =
        await repositories.socialProfiles.getByUsername(username);
      if (!loadedTarget) return targetNotFound();
      const target = await assertProfileTargetAvailable(
        repositories,
        reporterUserId,
        loadedTarget,
      );
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'profile',
        targetUserId: target.userId,
        reason,
        dedupeKey: `profile:${target.userId}`,
        targetSnapshot: assertSnapshotSize(buildProfileSnapshot(target)),
      });
      return receipt();
    },

    async reportWorkoutPost(reporterUserId, postId, reason) {
      const target = await repositories.socialReports.getWorkoutPostTarget(postId);
      if (!target) return targetNotFound();
      const author = await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        target.targetUserId,
      );
      const targetSnapshot: SocialReportWorkoutPostTargetSnapshotV1 = {
        schemaVersion: SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION,
        targetType: 'workout_post',
        post: {
          author: toEvidenceAuthor(author),
          caption: target.post.caption,
          workout: target.post.snapshot,
          createdAt: target.post.createdAt.toISOString(),
        },
      };
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'workout_post',
        targetUserId: target.targetUserId,
        postId,
        reason,
        dedupeKey: `workout_post:${postId}`,
        targetSnapshot: assertSnapshotSize(targetSnapshot),
      });
      return receipt();
    },

    async reportWorkoutComment(
      reporterUserId,
      postId,
      commentId,
      reason,
    ) {
      const target = await repositories.socialReports.getWorkoutCommentTarget(
        postId,
        commentId,
      );
      if (!target) return targetNotFound();
      const postAuthor = await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        target.postUserId,
      );
      const commentAuthor = await assertContentTargetAvailable(
        repositories,
        reporterUserId,
        target.targetUserId,
      );
      const targetSnapshot: SocialReportWorkoutCommentTargetSnapshotV1 = {
        schemaVersion: SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION,
        targetType: 'workout_comment',
        comment: {
          author: toEvidenceAuthor(commentAuthor),
          body: target.comment.body,
          createdAt: target.comment.createdAt.toISOString(),
        },
        post: {
          author: toEvidenceAuthor(postAuthor),
          createdAt: target.post.createdAt.toISOString(),
        },
      };
      await repositories.socialReports.create({
        reporterUserId,
        targetType: 'workout_comment',
        targetUserId: target.targetUserId,
        postId,
        commentId,
        reason,
        dedupeKey: `workout_comment:${postId}:${commentId}`,
        targetSnapshot: assertSnapshotSize(targetSnapshot),
      });
      return receipt();
    },
  };
};
