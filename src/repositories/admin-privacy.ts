import {
  and,
  count,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  max,
  ne,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { accountDeletionReceipts } from '../schema/account-deletion-receipts.js';
import {
  dataAccessExportArtifacts,
  dataAccessExportCleanupOperations,
  dataAccessExportDownloadGrants,
} from '../schema/data-access-export-delivery.js';
import { dataAccessExportRequests } from '../schema/data-access-export-requests.js';
import type { AdminCountByKey } from './admin-operations.js';

export type AdminPrivacyOperationsSnapshot = {
  exportRequests: {
    total: number;
    last7Days: number;
    latestCreatedAt: Date | null;
  };
  exportArtifacts: {
    total: number;
    stateCounts: AdminCountByKey[];
    failureCodeCounts: AdminCountByKey[];
  };
  activeDownloadGrants: number;
  cleanup: {
    statusCounts: AdminCountByKey[];
    overdue: number;
  };
  deletionReceipts: {
    total: number;
    createdLast7Days: number;
    completedLast7Days: number;
    latestCreatedAt: Date | null;
    statusCounts: AdminCountByKey[];
    blockerCodeCounts: AdminCountByKey[];
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string | null; value: unknown }[],
): AdminCountByKey[] =>
  rows
    .filter((row): row is { key: string; value: unknown } => row.key !== null)
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminPrivacyOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminPrivacyOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    requestTotalRows,
    requestRecentRows,
    requestLatestRows,
    artifactTotalRows,
    artifactStateRows,
    artifactFailureRows,
    activeGrantRows,
    cleanupStatusRows,
    overdueCleanupRows,
    deletionTotalRows,
    deletionRecentRows,
    deletionCompletedRows,
    deletionLatestRows,
    deletionStatusRows,
    deletionBlockerRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(dataAccessExportRequests),
    db
      .select({ value: count() })
      .from(dataAccessExportRequests)
      .where(gte(dataAccessExportRequests.createdAt, sevenDaysAgo)),
    db
      .select({ value: max(dataAccessExportRequests.createdAt) })
      .from(dataAccessExportRequests),
    db.select({ value: count() }).from(dataAccessExportArtifacts),
    db
      .select({ key: dataAccessExportArtifacts.state, value: count() })
      .from(dataAccessExportArtifacts)
      .groupBy(dataAccessExportArtifacts.state),
    db
      .select({ key: dataAccessExportArtifacts.failureCode, value: count() })
      .from(dataAccessExportArtifacts)
      .where(isNotNull(dataAccessExportArtifacts.failureCode))
      .groupBy(dataAccessExportArtifacts.failureCode),
    db
      .select({ value: count() })
      .from(dataAccessExportDownloadGrants)
      .where(
        and(
          isNull(dataAccessExportDownloadGrants.revokedAt),
          gt(dataAccessExportDownloadGrants.expiresAt, now),
        ),
      ),
    db
      .select({ key: dataAccessExportCleanupOperations.status, value: count() })
      .from(dataAccessExportCleanupOperations)
      .groupBy(dataAccessExportCleanupOperations.status),
    db
      .select({ value: count() })
      .from(dataAccessExportCleanupOperations)
      .where(
        and(
          ne(dataAccessExportCleanupOperations.status, 'completed'),
          lte(dataAccessExportCleanupOperations.dueAt, now),
        ),
      ),
    db.select({ value: count() }).from(accountDeletionReceipts),
    db
      .select({ value: count() })
      .from(accountDeletionReceipts)
      .where(gte(accountDeletionReceipts.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(accountDeletionReceipts)
      .where(
        and(
          eq(accountDeletionReceipts.status, 'completed'),
          gte(accountDeletionReceipts.completedAt, sevenDaysAgo),
        ),
      ),
    db
      .select({ value: max(accountDeletionReceipts.createdAt) })
      .from(accountDeletionReceipts),
    db
      .select({ key: accountDeletionReceipts.status, value: count() })
      .from(accountDeletionReceipts)
      .groupBy(accountDeletionReceipts.status),
    db
      .select({ key: accountDeletionReceipts.blockerCode, value: count() })
      .from(accountDeletionReceipts)
      .where(isNotNull(accountDeletionReceipts.blockerCode))
      .groupBy(accountDeletionReceipts.blockerCode),
  ]);

  return {
    exportRequests: {
      total: countValue(requestTotalRows[0]?.value),
      last7Days: countValue(requestRecentRows[0]?.value),
      latestCreatedAt: requestLatestRows[0]?.value ?? null,
    },
    exportArtifacts: {
      total: countValue(artifactTotalRows[0]?.value),
      stateCounts: normalizeCounts(artifactStateRows),
      failureCodeCounts: normalizeCounts(artifactFailureRows),
    },
    activeDownloadGrants: countValue(activeGrantRows[0]?.value),
    cleanup: {
      statusCounts: normalizeCounts(cleanupStatusRows),
      overdue: countValue(overdueCleanupRows[0]?.value),
    },
    deletionReceipts: {
      total: countValue(deletionTotalRows[0]?.value),
      createdLast7Days: countValue(deletionRecentRows[0]?.value),
      completedLast7Days: countValue(deletionCompletedRows[0]?.value),
      latestCreatedAt: deletionLatestRows[0]?.value ?? null,
      statusCounts: normalizeCounts(deletionStatusRows),
      blockerCodeCounts: normalizeCounts(deletionBlockerRows),
    },
  };
};
