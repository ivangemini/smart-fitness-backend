import { and, asc, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  socialModerationActions,
  type SocialModerationAction,
  type SocialModerationReasonCode,
} from '../schema/social-moderation-actions.js';
import {
  socialReports,
  type SocialReportStatus,
  type SocialReportTargetSnapshotV1,
  type SocialReportTargetType,
} from '../schema/social-reports.js';

export type SocialModerationQueueItem = {
  id: string;
  targetType: SocialReportTargetType;
  reason: string;
  status: SocialReportStatus;
  targetSnapshot: SocialReportTargetSnapshotV1;
  createdAt: Date;
  updatedAt: Date;
};

export type SocialModerationRestrictionTarget = {
  targetType: SocialReportTargetType;
  targetUserId: string;
  postId: string | null;
  commentId: string | null;
  status: SocialReportStatus;
};

export type CreateSocialModerationActionInput = {
  reportId: string;
  operatorId: string;
  action: SocialModerationAction;
  fromStatus: SocialReportStatus;
  toStatus: SocialReportStatus;
  reasonCode: SocialModerationReasonCode;
};

export class SocialModerationRepository extends BaseRepository {
  async listReports(
    status: SocialReportStatus,
    limit: number,
  ): Promise<SocialModerationQueueItem[]> {
    return this.execute(
      () =>
        this.db
          .select({
            id: socialReports.id,
            targetType: socialReports.targetType,
            reason: socialReports.reason,
            status: socialReports.status,
            targetSnapshot: socialReports.targetSnapshot,
            createdAt: socialReports.createdAt,
            updatedAt: socialReports.updatedAt,
          })
          .from(socialReports)
          .where(eq(socialReports.status, status))
          .orderBy(asc(socialReports.createdAt), asc(socialReports.id))
          .limit(limit),
      'Failed to list social moderation reports',
    );
  }

  async getReport(reportId: string): Promise<SocialModerationQueueItem | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          id: socialReports.id,
          targetType: socialReports.targetType,
          reason: socialReports.reason,
          status: socialReports.status,
          targetSnapshot: socialReports.targetSnapshot,
          createdAt: socialReports.createdAt,
          updatedAt: socialReports.updatedAt,
        })
        .from(socialReports)
        .where(eq(socialReports.id, reportId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load social moderation report');
  }

  async getRestrictionTarget(
    reportId: string,
  ): Promise<SocialModerationRestrictionTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          targetType: socialReports.targetType,
          targetUserId: socialReports.targetUserId,
          postId: socialReports.postId,
          commentId: socialReports.commentId,
          status: socialReports.status,
        })
        .from(socialReports)
        .where(eq(socialReports.id, reportId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load social moderation restriction target');
  }

  async updateStatusIfCurrent(
    reportId: string,
    fromStatus: SocialReportStatus,
    toStatus: SocialReportStatus,
  ): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialReports)
        .set({ status: toStatus, updatedAt: new Date() })
        .where(
          and(
            eq(socialReports.id, reportId),
            eq(socialReports.status, fromStatus),
          ),
        )
        .returning({ id: socialReports.id });
      return rows.length === 1;
    }, 'Failed to update social moderation report status');
  }

  async createAction(
    input: CreateSocialModerationActionInput,
  ): Promise<void> {
    return this.execute(async () => {
      await this.db.insert(socialModerationActions).values(input);
    }, 'Failed to append social moderation action');
  }
}
