import {
  and,
  count,
  countDistinct,
  desc,
  gt,
  gte,
  isNotNull,
  isNull,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { sessions } from '../schema/sessions.js';
import { users } from '../schema/users.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';

export type AdminDashboardSnapshot = {
  totalUsers: number;
  newUsersLast7Days: number;
  activeUsers: number;
  completedWorkoutsLast7Days: number;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type AdminUserPage = {
  total: number;
  users: AdminUserSummary[];
};

const countValue = (value: unknown): number => Number(value ?? 0);

export const getAdminDashboardSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminDashboardSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [totalUsersRows, newUsersRows, activeUsersRows, workoutRows] =
    await Promise.all([
      db
        .select({ value: count() })
        .from(users)
        .where(isNull(users.deletedAt)),
      db
        .select({ value: count() })
        .from(users)
        .where(and(isNull(users.deletedAt), gte(users.createdAt, sevenDaysAgo))),
      db
        .select({ value: countDistinct(sessions.userId) })
        .from(sessions)
        .where(
          and(
            isNull(sessions.deletedAt),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        ),
      db
        .select({ value: count() })
        .from(workoutSessions)
        .where(
          and(
            isNull(workoutSessions.deletedAt),
            isNotNull(workoutSessions.endedAt),
            gte(workoutSessions.startedAt, sevenDaysAgo),
          ),
        ),
    ]);

  return {
    totalUsers: countValue(totalUsersRows[0]?.value),
    newUsersLast7Days: countValue(newUsersRows[0]?.value),
    activeUsers: countValue(activeUsersRows[0]?.value),
    completedWorkoutsLast7Days: countValue(workoutRows[0]?.value),
  };
};

export const listAdminUsers = async (
  db: Database,
  input: { limit: number; offset: number },
): Promise<AdminUserPage> => {
  const [totalRows, userRows] = await Promise.all([
    db
      .select({ value: count() })
      .from(users)
      .where(isNull(users.deletedAt)),
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(isNull(users.deletedAt))
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(input.limit)
      .offset(input.offset),
  ]);

  return {
    total: countValue(totalRows[0]?.value),
    users: userRows,
  };
};
