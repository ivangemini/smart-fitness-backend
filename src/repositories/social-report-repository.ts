import { and, eq, isNull } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  commentIsNotModerationRestricted,
  postIsNotModerationRestricted,
  profileIsNotModerationRestricted,
} from './social-moderation-visibility.js';
import {
  socialReports,
  type SocialReportReasonCode,
  type SocialReportTargetSnapshotV1,
  type SocialReportTargetType,
} from '../schema/social-reports.js';
import {
  socialWorkoutComments,
  type SocialWorkoutCommentRow,
} from '../schema/social-workout-comments.js';
import {
  socialWorkoutPosts,
  type SocialWorkoutPostRow,
} from '../schema/social-workout-posts.js';

export type CreateSocialReportInput = {
  reporterUserId: string;
  targetType: SocialReportTargetType;
  targetUserId: string;
  postId?: string | null;
  commentId?: string | null;
  reason: SocialReportReasonCode;
  dedupeKey: string;
  targetSnapshot: SocialReportTargetSnapshotV1;
};

export type SocialReportWorkoutPostTarget = {
  targetUserId: string;
  post: SocialWorkoutPostRow;
};

export type SocialReportWorkoutCommentTarget = {
  targetUserId: string;
  postUserId: string;
  comment: SocialWorkoutCommentRow;
  post: SocialWorkoutPostRow;
};

export class SocialReportRepository extends BaseRepository {
  async create(input: CreateSocialReportInput): Promise<void> {
    return this.execute(async () => {
      await this.db
        .insert(socialReports)
        .values({
          reporterUserId: input.reporterUserId,
          targetType: input.targetType,
          targetUserId: input.targetUserId,
          postId: input.postId ?? null,
          commentId: input.commentId ?? null,
          reason: input.reason,
          dedupeKey: input.dedupeKey,
          targetSnapshot: input.targetSnapshot,
        })
        .onConflictDoNothing({
          target: [socialReports.reporterUserId, socialReports.dedupeKey],
        });
    }, 'Failed to create social report');
  }

  async getWorkoutPostTarget(
    postId: string,
  ): Promise<SocialReportWorkoutPostTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          targetUserId: socialWorkoutPosts.userId,
          post: socialWorkoutPosts,
        })
        .from(socialWorkoutPosts)
        .where(
          and(
            eq(socialWorkoutPosts.id, postId),
            isNull(socialWorkoutPosts.deletedAt),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutPosts.userId,
            ),
            postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social workout post report target');
  }

  async getWorkoutCommentTarget(
    postId: string,
    commentId: string,
  ): Promise<SocialReportWorkoutCommentTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          targetUserId: socialWorkoutComments.userId,
          postUserId: socialWorkoutPosts.userId,
          comment: socialWorkoutComments,
          post: socialWorkoutPosts,
        })
        .from(socialWorkoutComments)
        .innerJoin(
          socialWorkoutPosts,
          eq(socialWorkoutPosts.id, socialWorkoutComments.postId),
        )
        .where(
          and(
            eq(socialWorkoutComments.id, commentId),
            eq(socialWorkoutComments.postId, postId),
            isNull(socialWorkoutPosts.deletedAt),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutComments.userId,
            ),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutPosts.userId,
            ),
            postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
            commentIsNotModerationRestricted(
              this.db,
              socialWorkoutComments.id,
            ),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social workout comment report target');
  }
}
