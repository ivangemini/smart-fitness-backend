import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { pushDeliveryOutbox } from '../schema/push-delivery-outbox.js';
import { pushDeviceRegistrations } from '../schema/push-device-registrations.js';
import { conflicts } from '../schema/sync/conflicts.js';
import { syncOperations } from '../schema/sync/sync-operations.js';

export type AdminDeliverySyncCountByKey = {
  key: string;
  count: number;
};

export type AdminDeliverySyncOperationsSnapshot = {
  pushRegistrations: {
    active: number;
    uniqueUsers: number;
    platformCounts: AdminDeliverySyncCountByKey[];
    providerCounts: AdminDeliverySyncCountByKey[];
  };
  pushOutbox: {
    createdLast7Days: number;
    deliveredLast7Days: number;
    terminalLast7Days: number;
    dueNow: number;
    staleClaims: number;
    statusCounts: AdminDeliverySyncCountByKey[];
    failureCodeCountsLast7Days: AdminDeliverySyncCountByKey[];
  };
  syncOperations: {
    totalLast7Days: number;
    appliedLast7Days: number;
    withErrorLast7Days: number;
    statusCountsLast7Days: AdminDeliverySyncCountByKey[];
  };
  conflicts: {
    unresolved: number;
    detectedLast7Days: number;
    resolvedLast7Days: number;
    statusCounts: AdminDeliverySyncCountByKey[];
    typeCountsLast7Days: AdminDeliverySyncCountByKey[];
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminDeliverySyncCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminDeliverySyncOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminDeliverySyncOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const safeSyncStatus = sql<string>`case
    when ${syncOperations.status} ~ '^[A-Za-z0-9_.:-]{1,32}$'
      then ${syncOperations.status}
    else 'other'
  end`;
  const safeConflictStatus = sql<string>`case
    when ${conflicts.status} ~ '^[A-Za-z0-9_.:-]{1,32}$'
      then ${conflicts.status}
    else 'other'
  end`;
  const safeConflictType = sql<string>`case
    when ${conflicts.conflictType} ~ '^[A-Za-z0-9_.:-]{1,64}$'
      then ${conflicts.conflictType}
    else 'other'
  end`;
  const safePushFailureCode = sql<string>`case
    when ${pushDeliveryOutbox.lastErrorCode} ~ '^[a-z0-9_]{1,80}$'
      then ${pushDeliveryOutbox.lastErrorCode}
    else 'other'
  end`;

  const [
    activeRegistrationRows,
    registrationUserRows,
    registrationPlatformRows,
    registrationProviderRows,
    outboxCreatedRows,
    outboxDeliveredRows,
    outboxTerminalRows,
    outboxDueRows,
    outboxStaleClaimRows,
    outboxStatusRows,
    outboxFailureRows,
    syncTotalRows,
    syncAppliedRows,
    syncErrorRows,
    syncStatusRows,
    unresolvedConflictRows,
    detectedConflictRows,
    resolvedConflictRows,
    conflictStatusRows,
    conflictTypeRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(pushDeviceRegistrations)
      .where(isNull(pushDeviceRegistrations.invalidatedAt)),
    db
      .select({ value: countDistinct(pushDeviceRegistrations.userId) })
      .from(pushDeviceRegistrations)
      .where(isNull(pushDeviceRegistrations.invalidatedAt)),
    db
      .select({ key: pushDeviceRegistrations.platform, value: count() })
      .from(pushDeviceRegistrations)
      .where(isNull(pushDeviceRegistrations.invalidatedAt))
      .groupBy(pushDeviceRegistrations.platform),
    db
      .select({ key: pushDeviceRegistrations.provider, value: count() })
      .from(pushDeviceRegistrations)
      .where(isNull(pushDeviceRegistrations.invalidatedAt))
      .groupBy(pushDeviceRegistrations.provider),
    db
      .select({ value: count() })
      .from(pushDeliveryOutbox)
      .where(gte(pushDeliveryOutbox.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(pushDeliveryOutbox)
      .where(gte(pushDeliveryOutbox.deliveredAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(pushDeliveryOutbox)
      .where(gte(pushDeliveryOutbox.terminalAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(pushDeliveryOutbox)
      .where(
        and(
          inArray(pushDeliveryOutbox.status, ['pending', 'retryable']),
          lte(pushDeliveryOutbox.nextAttemptAt, now),
        ),
      ),
    db
      .select({ value: count() })
      .from(pushDeliveryOutbox)
      .where(
        and(
          eq(pushDeliveryOutbox.status, 'claimed'),
          lte(pushDeliveryOutbox.claimLeaseExpiresAt, now),
        ),
      ),
    db
      .select({ key: pushDeliveryOutbox.status, value: count() })
      .from(pushDeliveryOutbox)
      .groupBy(pushDeliveryOutbox.status),
    db
      .select({ key: safePushFailureCode, value: count() })
      .from(pushDeliveryOutbox)
      .where(
        and(
          gte(pushDeliveryOutbox.createdAt, sevenDaysAgo),
          isNotNull(pushDeliveryOutbox.lastErrorCode),
        ),
      )
      .groupBy(safePushFailureCode),
    db
      .select({ value: count() })
      .from(syncOperations)
      .where(gte(syncOperations.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(syncOperations)
      .where(gte(syncOperations.appliedAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(syncOperations)
      .where(
        and(
          gte(syncOperations.createdAt, sevenDaysAgo),
          isNotNull(syncOperations.error),
        ),
      ),
    db
      .select({ key: safeSyncStatus, value: count() })
      .from(syncOperations)
      .where(gte(syncOperations.createdAt, sevenDaysAgo))
      .groupBy(safeSyncStatus),
    db
      .select({ value: count() })
      .from(conflicts)
      .where(isNull(conflicts.resolvedAt)),
    db
      .select({ value: count() })
      .from(conflicts)
      .where(gte(conflicts.detectedAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(conflicts)
      .where(gte(conflicts.resolvedAt, sevenDaysAgo)),
    db
      .select({ key: safeConflictStatus, value: count() })
      .from(conflicts)
      .groupBy(safeConflictStatus),
    db
      .select({ key: safeConflictType, value: count() })
      .from(conflicts)
      .where(gte(conflicts.detectedAt, sevenDaysAgo))
      .groupBy(safeConflictType),
  ]);

  return {
    pushRegistrations: {
      active: countValue(activeRegistrationRows[0]?.value),
      uniqueUsers: countValue(registrationUserRows[0]?.value),
      platformCounts: normalizeCounts(registrationPlatformRows),
      providerCounts: normalizeCounts(registrationProviderRows),
    },
    pushOutbox: {
      createdLast7Days: countValue(outboxCreatedRows[0]?.value),
      deliveredLast7Days: countValue(outboxDeliveredRows[0]?.value),
      terminalLast7Days: countValue(outboxTerminalRows[0]?.value),
      dueNow: countValue(outboxDueRows[0]?.value),
      staleClaims: countValue(outboxStaleClaimRows[0]?.value),
      statusCounts: normalizeCounts(outboxStatusRows),
      failureCodeCountsLast7Days: normalizeCounts(outboxFailureRows),
    },
    syncOperations: {
      totalLast7Days: countValue(syncTotalRows[0]?.value),
      appliedLast7Days: countValue(syncAppliedRows[0]?.value),
      withErrorLast7Days: countValue(syncErrorRows[0]?.value),
      statusCountsLast7Days: normalizeCounts(syncStatusRows),
    },
    conflicts: {
      unresolved: countValue(unresolvedConflictRows[0]?.value),
      detectedLast7Days: countValue(detectedConflictRows[0]?.value),
      resolvedLast7Days: countValue(resolvedConflictRows[0]?.value),
      statusCounts: normalizeCounts(conflictStatusRows),
      typeCountsLast7Days: normalizeCounts(conflictTypeRows),
    },
  };
};
