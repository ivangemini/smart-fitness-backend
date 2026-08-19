import {
  and,
  count,
  countDistinct,
  desc,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { coachRuns } from '../schema/coach/coach-runs.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { labDocuments } from '../schema/labs.js';
import { sessions } from '../schema/sessions.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';

export type AdminDashboardSnapshot = {
  totalUsers: number;
  newUsersLast7Days: number;
  newUsersLast30Days: number;
  activeUsers: number;
  completedWorkoutsLast7Days: number;
  foodEntriesLast7Days: number;
  coachRunsLast7Days: number;
  labDocumentsLast7Days: number;
  socialPostsLast7Days: number;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
  updatedAt: Date;
  activeSessions: number;
  lastSessionAt: Date | null;
  completedWorkouts: number;
  lastWorkoutAt: Date | null;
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
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalUsersRows,
    newUsers7Rows,
    newUsers30Rows,
    activeUsersRows,
    workoutRows,
    foodRows,
    coachRows,
    labRows,
    socialRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(users).where(isNull(users.deletedAt)),
    db
      .select({ value: count() })
      .from(users)
      .where(and(isNull(users.deletedAt), gte(users.createdAt, sevenDaysAgo))),
    db
      .select({ value: count() })
      .from(users)
      .where(and(isNull(users.deletedAt), gte(users.createdAt, thirtyDaysAgo))),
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
    db
      .select({ value: count() })
      .from(foodEntries)
      .where(
        and(
          isNull(foodEntries.deletedAt),
          gte(foodEntries.consumedAt, sevenDaysAgo),
        ),
      ),
    db
      .select({ value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(labDocuments)
      .where(gte(labDocuments.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(socialWorkoutPosts)
      .where(
        and(
          isNull(socialWorkoutPosts.deletedAt),
          gte(socialWorkoutPosts.createdAt, sevenDaysAgo),
        ),
      ),
  ]);

  return {
    totalUsers: countValue(totalUsersRows[0]?.value),
    newUsersLast7Days: countValue(newUsers7Rows[0]?.value),
    newUsersLast30Days: countValue(newUsers30Rows[0]?.value),
    activeUsers: countValue(activeUsersRows[0]?.value),
    completedWorkoutsLast7Days: countValue(workoutRows[0]?.value),
    foodEntriesLast7Days: countValue(foodRows[0]?.value),
    coachRunsLast7Days: countValue(coachRows[0]?.value),
    labDocumentsLast7Days: countValue(labRows[0]?.value),
    socialPostsLast7Days: countValue(socialRows[0]?.value),
  };
};

export const listAdminUsers = async (
  db: Database,
  input: { limit: number; offset: number; query?: string },
  now = new Date(),
): Promise<AdminUserPage> => {
  const normalizedQuery = input.query?.trim();
  const searchCondition = normalizedQuery
    ? or(
        ilike(users.email, `%${normalizedQuery}%`),
        ilike(users.displayName, `%${normalizedQuery}%`),
      )
    : undefined;
  const userCondition = searchCondition
    ? and(isNull(users.deletedAt), searchCondition)
    : isNull(users.deletedAt);

  const [totalRows, userRows] = await Promise.all([
    db.select({ value: count() }).from(users).where(userCondition),
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(userCondition)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(input.limit)
      .offset(input.offset),
  ]);

  if (userRows.length === 0) {
    return { total: countValue(totalRows[0]?.value), users: [] };
  }

  const userIds = userRows.map((user) => user.id);
  const [sessionRows, workoutRows] = await Promise.all([
    db
      .select({
        userId: sessions.userId,
        activeSessions: count(),
        lastSessionAt: max(sessions.createdAt),
      })
      .from(sessions)
      .where(
        and(
          inArray(sessions.userId, userIds),
          isNull(sessions.deletedAt),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .groupBy(sessions.userId),
    db
      .select({
        userId: workoutSessions.userId,
        completedWorkouts: count(),
        lastWorkoutAt: max(workoutSessions.endedAt),
      })
      .from(workoutSessions)
      .where(
        and(
          inArray(workoutSessions.userId, userIds),
          isNull(workoutSessions.deletedAt),
          isNotNull(workoutSessions.endedAt),
        ),
      )
      .groupBy(workoutSessions.userId),
  ]);

  const sessionsByUser = new Map(
    sessionRows.map((row) => [
      row.userId,
      {
        activeSessions: countValue(row.activeSessions),
        lastSessionAt: row.lastSessionAt,
      },
    ]),
  );
  const workoutsByUser = new Map(
    workoutRows.map((row) => [
      row.userId,
      {
        completedWorkouts: countValue(row.completedWorkouts),
        lastWorkoutAt: row.lastWorkoutAt,
      },
    ]),
  );

  return {
    total: countValue(totalRows[0]?.value),
    users: userRows.map((user) => ({
      ...user,
      activeSessions: sessionsByUser.get(user.id)?.activeSessions ?? 0,
      lastSessionAt: sessionsByUser.get(user.id)?.lastSessionAt ?? null,
      completedWorkouts: workoutsByUser.get(user.id)?.completedWorkouts ?? 0,
      lastWorkoutAt: workoutsByUser.get(user.id)?.lastWorkoutAt ?? null,
    })),
  };
};
