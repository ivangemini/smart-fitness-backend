import { and, eq, isNull } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  socialReports,
  type SocialReportReasonCode,
  type SocialReportTargetType,
} from '../schema/social-reports.js';
import { socialWorkoutComments } from '../schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';

export type CreateSocialReportInput = {
  reporterUserId: string;
  targetType: SocialReportTargetType;
  targetUserId: string;
  postId?: string | null;
  commentId?: string | null;
  reason: SocialReportReasonCode;
  dedupeKey: string;
};

export type SocialReportTarget = {
  targetUserId: string;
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
        })
        .onConflictDoNothing({
          target: [socialReports.reporterUserId, socialReports.dedupeKey],
        });
    }, 'Failed to create social report');
  }

  async getWorkoutPostTarget(
    postId: string,
  ): Promise<SocialReportTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ targetUserId: socialWorkoutPosts.userId })
        .from(socialWorkoutPosts)
        .where(
          and(
            eq(socialWorkoutPosts.id, postId),
            isNull(socialWorkoutPosts.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load social workout post report target');
  }

  async getWorkoutCommentTarget(
    postId: string,
    commentId: string,
  ): Promise<SocialReportTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ targetUserId: socialWorkoutComments.userId })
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
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load social workout comment report target');
  }
}
