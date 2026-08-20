import { and, count, countDistinct, eq, gte, max, sql } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { socialContentModerationRuns } from '../schema/social-content-moderation-runs.js';
import { socialModerationActions } from '../schema/social-moderation-actions.js';
import { socialModerationRestrictions } from '../schema/social-moderation-restrictions.js';
import { socialReports } from '../schema/social-reports.js';

export type AdminSocialCountByKey = {
  key: string;
  count: number;
};

export type AdminSocialOperationsSnapshot = {
  reports: {
    total: number;
    last7Days: number;
    latestCreatedAt: Date | null;
    statusCounts: AdminSocialCountByKey[];
    reasonCounts: AdminSocialCountByKey[];
    targetTypeCounts: AdminSocialCountByKey[];
  };
  moderationActions: {
    total: number;
    last7Days: number;
    actionCounts: AdminSocialCountByKey[];
  };
  restrictions: {
    active: number;
    activeTargetTypeCounts: AdminSocialCountByKey[];
  };
  automatedModeration: {
    totalRunsLast7Days: number;
    uniqueUsersLast7Days: number;
    averageLatencyMs: number;
    decisionCounts: AdminSocialCountByKey[];
    terminalStateCounts: AdminSocialCountByKey[];
    surfaceCounts: AdminSocialCountByKey[];
    failureCodeCounts: AdminSocialCountByKey[];
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminSocialCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminSocialOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminSocialOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const averageLatencyMs = sql<number>`coalesce(avg(${socialContentModerationRuns.latencyMs}), 0)::double precision`;
  const failureCode = sql<string>`case
    when ${socialContentModerationRuns.failureCode} is null then 'none'
    when ${socialContentModerationRuns.failureCode} ~ '^[a-z0-9_]{1,64}$'
      then ${socialContentModerationRuns.failureCode}
    else 'other'
  end`;

  const [
    reportTotalRows,
    reportRecentRows,
    reportLatestRows,
    reportStatusRows,
    reportReasonRows,
    reportTargetRows,
    actionTotalRows,
    actionRecentRows,
    actionTypeRows,
    activeRestrictionRows,
    activeRestrictionTargetRows,
    moderationRunRows,
    moderationUserRows,
    moderationLatencyRows,
    moderationDecisionRows,
    moderationTerminalRows,
    moderationSurfaceRows,
    moderationFailureRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(socialReports),
    db
      .select({ value: count() })
      .from(socialReports)
      .where(gte(socialReports.createdAt, sevenDaysAgo)),
    db.select({ value: max(socialReports.createdAt) }).from(socialReports),
    db
      .select({ key: socialReports.status, value: count() })
      .from(socialReports)
      .groupBy(socialReports.status),
    db
      .select({ key: socialReports.reason, value: count() })
      .from(socialReports)
      .groupBy(socialReports.reason),
    db
      .select({ key: socialReports.targetType, value: count() })
      .from(socialReports)
      .groupBy(socialReports.targetType),
    db.select({ value: count() }).from(socialModerationActions),
    db
      .select({ value: count() })
      .from(socialModerationActions)
      .where(gte(socialModerationActions.createdAt, sevenDaysAgo)),
    db
      .select({ key: socialModerationActions.action, value: count() })
      .from(socialModerationActions)
      .groupBy(socialModerationActions.action),
    db
      .select({ value: count() })
      .from(socialModerationRestrictions)
      .where(eq(socialModerationRestrictions.active, true)),
    db
      .select({ key: socialModerationRestrictions.targetType, value: count() })
      .from(socialModerationRestrictions)
      .where(eq(socialModerationRestrictions.active, true))
      .groupBy(socialModerationRestrictions.targetType),
    db
      .select({ value: count() })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo)),
    db
      .select({ value: countDistinct(socialContentModerationRuns.userId) })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo)),
    db
      .select({ value: averageLatencyMs })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo)),
    db
      .select({ key: socialContentModerationRuns.decision, value: count() })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo))
      .groupBy(socialContentModerationRuns.decision),
    db
      .select({
        key: socialContentModerationRuns.terminalState,
        value: count(),
      })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo))
      .groupBy(socialContentModerationRuns.terminalState),
    db
      .select({ key: socialContentModerationRuns.surface, value: count() })
      .from(socialContentModerationRuns)
      .where(gte(socialContentModerationRuns.createdAt, sevenDaysAgo))
      .groupBy(socialContentModerationRuns.surface),
    db
      .select({ key: failureCode, value: count() })
      .from(socialContentModerationRuns)
      .where(
        and(
          gte(socialContentModerationRuns.createdAt, sevenDaysAgo),
          sql`${socialContentModerationRuns.failureCode} is not null`,
        ),
      )
      .groupBy(failureCode),
  ]);

  return {
    reports: {
      total: countValue(reportTotalRows[0]?.value),
      last7Days: countValue(reportRecentRows[0]?.value),
      latestCreatedAt: reportLatestRows[0]?.value ?? null,
      statusCounts: normalizeCounts(reportStatusRows),
      reasonCounts: normalizeCounts(reportReasonRows),
      targetTypeCounts: normalizeCounts(reportTargetRows),
    },
    moderationActions: {
      total: countValue(actionTotalRows[0]?.value),
      last7Days: countValue(actionRecentRows[0]?.value),
      actionCounts: normalizeCounts(actionTypeRows),
    },
    restrictions: {
      active: countValue(activeRestrictionRows[0]?.value),
      activeTargetTypeCounts: normalizeCounts(activeRestrictionTargetRows),
    },
    automatedModeration: {
      totalRunsLast7Days: countValue(moderationRunRows[0]?.value),
      uniqueUsersLast7Days: countValue(moderationUserRows[0]?.value),
      averageLatencyMs: countValue(moderationLatencyRows[0]?.value),
      decisionCounts: normalizeCounts(moderationDecisionRows),
      terminalStateCounts: normalizeCounts(moderationTerminalRows),
      surfaceCounts: normalizeCounts(moderationSurfaceRows),
      failureCodeCounts: normalizeCounts(moderationFailureRows),
    },
  };
};
