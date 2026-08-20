import {
  and,
  count,
  countDistinct,
  gt,
  gte,
  isNull,
  lt,
  lte,
  max,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { devices } from '../schema/devices.js';
import { passwordResetTokens } from '../schema/password-reset-tokens.js';
import { sessions } from '../schema/sessions.js';

export type AdminSecurityOperationsSnapshot = {
  sessions: {
    expiredUnrevoked: number;
  };
  devices: {
    stale30Days: number;
  };
  passwordResets: {
    createdLast7Days: number;
    active: number;
    activeUniqueUsers: number;
    consumedLast7Days: number;
    expiredUnused: number;
    latestCreatedAt: Date | null;
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

export const getAdminSecurityOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminSecurityOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    expiredSessionRows,
    staleDeviceRows,
    resetRecentRows,
    resetActiveRows,
    resetActiveUserRows,
    resetConsumedRows,
    resetExpiredRows,
    resetLatestRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(sessions)
      .where(
        and(
          isNull(sessions.deletedAt),
          isNull(sessions.revokedAt),
          lte(sessions.expiresAt, now),
        ),
      ),
    db
      .select({ value: count() })
      .from(devices)
      .where(
        and(isNull(devices.deletedAt), lt(devices.lastSeenAt, thirtyDaysAgo)),
      ),
    db
      .select({ value: count() })
      .from(passwordResetTokens)
      .where(gte(passwordResetTokens.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(passwordResetTokens)
      .where(
        and(
          isNull(passwordResetTokens.consumedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      ),
    db
      .select({ value: countDistinct(passwordResetTokens.userId) })
      .from(passwordResetTokens)
      .where(
        and(
          isNull(passwordResetTokens.consumedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      ),
    db
      .select({ value: count() })
      .from(passwordResetTokens)
      .where(gte(passwordResetTokens.consumedAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(passwordResetTokens)
      .where(
        and(
          isNull(passwordResetTokens.consumedAt),
          lte(passwordResetTokens.expiresAt, now),
        ),
      ),
    db
      .select({ value: max(passwordResetTokens.createdAt) })
      .from(passwordResetTokens),
  ]);

  return {
    sessions: {
      expiredUnrevoked: countValue(expiredSessionRows[0]?.value),
    },
    devices: {
      stale30Days: countValue(staleDeviceRows[0]?.value),
    },
    passwordResets: {
      createdLast7Days: countValue(resetRecentRows[0]?.value),
      active: countValue(resetActiveRows[0]?.value),
      activeUniqueUsers: countValue(resetActiveUserRows[0]?.value),
      consumedLast7Days: countValue(resetConsumedRows[0]?.value),
      expiredUnused: countValue(resetExpiredRows[0]?.value),
      latestCreatedAt: resetLatestRows[0]?.value ?? null,
    },
  };
};
