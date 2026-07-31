import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  socialReports,
  type SocialReportReasonCode,
  type SocialReportTargetType,
} from '../schema/social-reports.js';

export type CreateSocialReportInput = {
  reporterUserId: string;
  targetType: SocialReportTargetType;
  targetUserId: string;
  postId?: string | null;
  commentId?: string | null;
  reason: SocialReportReasonCode;
  dedupeKey: string;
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

  async exists(
    reporterUserId: string,
    dedupeKey: string,
  ): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: socialReports.id })
        .from(socialReports)
        .where(
          and(
            eq(socialReports.reporterUserId, reporterUserId),
            eq(socialReports.dedupeKey, dedupeKey),
          ),
        )
        .limit(1);
      return Boolean(row);
    }, 'Failed to load social report');
  }
}
