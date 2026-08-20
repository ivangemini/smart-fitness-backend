import { count, countDistinct, gte, isNull, max } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { socialNotifications } from '../schema/social-notifications.js';

export type AdminNotificationCountByKey = {
  key: string;
  count: number;
};

export type AdminNotificationOperationsSnapshot = {
  total: number;
  createdLast7Days: number;
  uniqueRecipientsLast7Days: number;
  readLast7Days: number;
  unread: number;
  latestCreatedAt: Date | null;
  typeCountsLast7Days: AdminNotificationCountByKey[];
  unreadTypeCounts: AdminNotificationCountByKey[];
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminNotificationCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminNotificationOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminNotificationOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalRows,
    recentRows,
    recentRecipientRows,
    recentReadRows,
    unreadRows,
    latestRows,
    recentTypeRows,
    unreadTypeRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(socialNotifications),
    db
      .select({ value: count() })
      .from(socialNotifications)
      .where(gte(socialNotifications.createdAt, sevenDaysAgo)),
    db
      .select({ value: countDistinct(socialNotifications.userId) })
      .from(socialNotifications)
      .where(gte(socialNotifications.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(socialNotifications)
      .where(gte(socialNotifications.readAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(socialNotifications)
      .where(isNull(socialNotifications.readAt)),
    db
      .select({ value: max(socialNotifications.createdAt) })
      .from(socialNotifications),
    db
      .select({ key: socialNotifications.type, value: count() })
      .from(socialNotifications)
      .where(gte(socialNotifications.createdAt, sevenDaysAgo))
      .groupBy(socialNotifications.type),
    db
      .select({ key: socialNotifications.type, value: count() })
      .from(socialNotifications)
      .where(isNull(socialNotifications.readAt))
      .groupBy(socialNotifications.type),
  ]);

  return {
    total: countValue(totalRows[0]?.value),
    createdLast7Days: countValue(recentRows[0]?.value),
    uniqueRecipientsLast7Days: countValue(recentRecipientRows[0]?.value),
    readLast7Days: countValue(recentReadRows[0]?.value),
    unread: countValue(unreadRows[0]?.value),
    latestCreatedAt: latestRows[0]?.value ?? null,
    typeCountsLast7Days: normalizeCounts(recentTypeRows),
    unreadTypeCounts: normalizeCounts(unreadTypeRows),
  };
};
