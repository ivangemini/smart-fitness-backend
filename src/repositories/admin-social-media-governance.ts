import { and, count, eq, gt, gte, lte, ne } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { socialMediaAppeals } from '../schema/social-media-appeals.js';
import { socialMediaAssets } from '../schema/social-media-assets.js';
import {
  socialMediaCleanupEvents,
  socialMediaCleanupOperations,
  socialMediaLegalHolds,
} from '../schema/social-media-cleanup-operations.js';
import { socialMediaReviewActions } from '../schema/social-media-review-actions.js';
import { socialMediaReviewEvidenceExports } from '../schema/social-media-review-evidence-exports.js';

export type AdminSocialMediaGovernanceCountByKey = {
  key: string;
  count: number;
};

export type AdminSocialMediaGovernanceSnapshot = {
  assets: {
    total: number;
    createdLast7Days: number;
    reviewRequired: number;
    failed: number;
    staleProcessingLeases: number;
    stateCounts: AdminSocialMediaGovernanceCountByKey[];
  };
  appeals: {
    total: number;
    pending: number;
    createdLast7Days: number;
    statusCounts: AdminSocialMediaGovernanceCountByKey[];
    reasonCounts: AdminSocialMediaGovernanceCountByKey[];
  };
  manualReview: {
    actionsLast7Days: number;
    evidenceExportsLast7Days: number;
    actionCountsLast7Days: AdminSocialMediaGovernanceCountByKey[];
  };
  cleanup: {
    dueNow: number;
    staleClaims: number;
    statusCounts: AdminSocialMediaGovernanceCountByKey[];
    targetCounts: AdminSocialMediaGovernanceCountByKey[];
    eventTypeCountsLast7Days: AdminSocialMediaGovernanceCountByKey[];
  };
  legalHolds: {
    active: number;
    expiringNext7Days: number;
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminSocialMediaGovernanceCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminSocialMediaGovernanceSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminSocialMediaGovernanceSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    assetTotalRows,
    assetRecentRows,
    assetReviewRows,
    assetFailedRows,
    assetStaleProcessingRows,
    assetStateRows,
    appealTotalRows,
    appealPendingRows,
    appealRecentRows,
    appealStatusRows,
    appealReasonRows,
    reviewActionRecentRows,
    reviewActionTypeRows,
    evidenceExportRecentRows,
    cleanupDueRows,
    cleanupStaleClaimRows,
    cleanupStatusRows,
    cleanupTargetRows,
    cleanupEventRows,
    activeHoldRows,
    expiringHoldRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(socialMediaAssets),
    db
      .select({ value: count() })
      .from(socialMediaAssets)
      .where(gte(socialMediaAssets.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(socialMediaAssets)
      .where(eq(socialMediaAssets.state, 'review_required')),
    db
      .select({ value: count() })
      .from(socialMediaAssets)
      .where(eq(socialMediaAssets.state, 'failed')),
    db
      .select({ value: count() })
      .from(socialMediaAssets)
      .where(
        and(
          eq(socialMediaAssets.state, 'processing'),
          lte(socialMediaAssets.processingLeaseExpiresAt, now),
        ),
      ),
    db
      .select({ key: socialMediaAssets.state, value: count() })
      .from(socialMediaAssets)
      .groupBy(socialMediaAssets.state),
    db.select({ value: count() }).from(socialMediaAppeals),
    db
      .select({ value: count() })
      .from(socialMediaAppeals)
      .where(eq(socialMediaAppeals.status, 'pending')),
    db
      .select({ value: count() })
      .from(socialMediaAppeals)
      .where(gte(socialMediaAppeals.createdAt, sevenDaysAgo)),
    db
      .select({ key: socialMediaAppeals.status, value: count() })
      .from(socialMediaAppeals)
      .groupBy(socialMediaAppeals.status),
    db
      .select({ key: socialMediaAppeals.reasonCode, value: count() })
      .from(socialMediaAppeals)
      .groupBy(socialMediaAppeals.reasonCode),
    db
      .select({ value: count() })
      .from(socialMediaReviewActions)
      .where(gte(socialMediaReviewActions.createdAt, sevenDaysAgo)),
    db
      .select({ key: socialMediaReviewActions.action, value: count() })
      .from(socialMediaReviewActions)
      .where(gte(socialMediaReviewActions.createdAt, sevenDaysAgo))
      .groupBy(socialMediaReviewActions.action),
    db
      .select({ value: count() })
      .from(socialMediaReviewEvidenceExports)
      .where(gte(socialMediaReviewEvidenceExports.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(socialMediaCleanupOperations)
      .where(
        and(
          ne(socialMediaCleanupOperations.status, 'completed'),
          lte(socialMediaCleanupOperations.dueAt, now),
        ),
      ),
    db
      .select({ value: count() })
      .from(socialMediaCleanupOperations)
      .where(
        and(
          eq(socialMediaCleanupOperations.status, 'claimed'),
          lte(socialMediaCleanupOperations.claimLeaseExpiresAt, now),
        ),
      ),
    db
      .select({ key: socialMediaCleanupOperations.status, value: count() })
      .from(socialMediaCleanupOperations)
      .groupBy(socialMediaCleanupOperations.status),
    db
      .select({ key: socialMediaCleanupOperations.target, value: count() })
      .from(socialMediaCleanupOperations)
      .groupBy(socialMediaCleanupOperations.target),
    db
      .select({ key: socialMediaCleanupEvents.eventType, value: count() })
      .from(socialMediaCleanupEvents)
      .where(gte(socialMediaCleanupEvents.createdAt, sevenDaysAgo))
      .groupBy(socialMediaCleanupEvents.eventType),
    db
      .select({ value: count() })
      .from(socialMediaLegalHolds)
      .where(gt(socialMediaLegalHolds.holdUntil, now)),
    db
      .select({ value: count() })
      .from(socialMediaLegalHolds)
      .where(
        and(
          gt(socialMediaLegalHolds.holdUntil, now),
          lte(socialMediaLegalHolds.holdUntil, sevenDaysAhead),
        ),
      ),
  ]);

  return {
    assets: {
      total: countValue(assetTotalRows[0]?.value),
      createdLast7Days: countValue(assetRecentRows[0]?.value),
      reviewRequired: countValue(assetReviewRows[0]?.value),
      failed: countValue(assetFailedRows[0]?.value),
      staleProcessingLeases: countValue(assetStaleProcessingRows[0]?.value),
      stateCounts: normalizeCounts(assetStateRows),
    },
    appeals: {
      total: countValue(appealTotalRows[0]?.value),
      pending: countValue(appealPendingRows[0]?.value),
      createdLast7Days: countValue(appealRecentRows[0]?.value),
      statusCounts: normalizeCounts(appealStatusRows),
      reasonCounts: normalizeCounts(appealReasonRows),
    },
    manualReview: {
      actionsLast7Days: countValue(reviewActionRecentRows[0]?.value),
      evidenceExportsLast7Days: countValue(evidenceExportRecentRows[0]?.value),
      actionCountsLast7Days: normalizeCounts(reviewActionTypeRows),
    },
    cleanup: {
      dueNow: countValue(cleanupDueRows[0]?.value),
      staleClaims: countValue(cleanupStaleClaimRows[0]?.value),
      statusCounts: normalizeCounts(cleanupStatusRows),
      targetCounts: normalizeCounts(cleanupTargetRows),
      eventTypeCountsLast7Days: normalizeCounts(cleanupEventRows),
    },
    legalHolds: {
      active: countValue(activeHoldRows[0]?.value),
      expiringNext7Days: countValue(expiringHoldRows[0]?.value),
    },
  };
};
