import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
  sql,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { coachRuns } from '../schema/coach/coach-runs.js';
import { devices } from '../schema/devices.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { labDocuments } from '../schema/labs.js';
import { sessions } from '../schema/sessions.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';

export type AdminDashboardCountByKey = {
  key: string;
  count: number;
};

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
  totalDevices: number;
  devicesSeenLast7Days: number;
  uniqueDeviceUsersLast7Days: number;
  activeSessions: number;
  sessionsCreatedLast7Days: number;
  revokedSessionsLast7Days: number;
  devicePlatformCounts: AdminDashboardCountByKey[];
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

export type AdminUsersSort = 'newest' | 'oldest';

export type AdminUserSessionSummary = {
  id: string;
  deviceId: string;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  deviceLastSeenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  status: 'active' | 'expired' | 'revoked';
};

export type AdminUserDetail = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
  updatedAt: Date;
  activeSessions: number;
  completedWorkouts: number;
  foodEntries: number;
  coachRuns: number;
  sessions: AdminUserSessionSummary[];
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeDashboardCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminDashboardCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminDashboardSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminDashboardSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const platformBucket = sql<string>`case
    when lower(${devices.platform}) = 'ios' then 'ios'
    when lower(${devices.platform}) = 'android' then 'android'
    when lower(${devices.platform}) = 'web-admin' then 'web-admin'
    else 'other'
  end`;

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
    totalDeviceRows,
    recentDeviceRows,
    recentDeviceUserRows,
    activeSessionRows,
    recentSessionRows,
    revokedSessionRows,
    platformRows,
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
    db
      .select({ value: count() })
      .from(devices)
      .where(isNull(devices.deletedAt)),
    db
      .select({ value: count() })
      .from(devices)
      .where(
        and(isNull(devices.deletedAt), gte(devices.lastSeenAt, sevenDaysAgo)),
      ),
    db
      .select({ value: countDistinct(devices.userId) })
      .from(devices)
      .where(
        and(isNull(devices.deletedAt), gte(devices.lastSeenAt, sevenDaysAgo)),
      ),
    db
      .select({ value: count() })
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
      .from(sessions)
      .where(
        and(isNull(sessions.deletedAt), gte(sessions.createdAt, sevenDaysAgo)),
      ),
    db
      .select({ value: count() })
      .from(sessions)
      .where(
        and(isNull(sessions.deletedAt), gte(sessions.revokedAt, sevenDaysAgo)),
      ),
    db
      .select({ key: platformBucket, value: count() })
      .from(devices)
      .where(isNull(devices.deletedAt))
      .groupBy(platformBucket),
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
    totalDevices: countValue(totalDeviceRows[0]?.value),
    devicesSeenLast7Days: countValue(recentDeviceRows[0]?.value),
    uniqueDeviceUsersLast7Days: countValue(recentDeviceUserRows[0]?.value),
    activeSessions: countValue(activeSessionRows[0]?.value),
    sessionsCreatedLast7Days: countValue(recentSessionRows[0]?.value),
    revokedSessionsLast7Days: countValue(revokedSessionRows[0]?.value),
    devicePlatformCounts: normalizeDashboardCounts(platformRows),
  };
};

export const listAdminUsers = async (
  db: Database,
  input: {
    limit: number;
    offset: number;
    query?: string;
    sort?: AdminUsersSort;
  },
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
  const primaryOrder =
    input.sort === 'oldest' ? asc(users.createdAt) : desc(users.createdAt);
  const tieBreakerOrder =
    input.sort === 'oldest' ? asc(users.id) : desc(users.id);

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
      .orderBy(primaryOrder, tieBreakerOrder)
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

export const getAdminUserDetail = async (
  db: Database,
  userId: string,
  now = new Date(),
): Promise<AdminUserDetail | null> => {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!user) return null;

  const [sessionRows, activeSessionRows, workoutRows, foodRows, coachRows] =
    await Promise.all([
      db
        .select({
          id: sessions.id,
          deviceId: sessions.deviceId,
          deviceName: devices.deviceName,
          platform: devices.platform,
          appVersion: devices.appVersion,
          deviceLastSeenAt: devices.lastSeenAt,
          createdAt: sessions.createdAt,
          updatedAt: sessions.updatedAt,
          expiresAt: sessions.expiresAt,
          revokedAt: sessions.revokedAt,
        })
        .from(sessions)
        .leftJoin(devices, eq(sessions.deviceId, devices.id))
        .where(and(eq(sessions.userId, userId), isNull(sessions.deletedAt)))
        .orderBy(desc(sessions.createdAt))
        .limit(20),
      db
        .select({ value: count() })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, userId),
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
            eq(workoutSessions.userId, userId),
            isNull(workoutSessions.deletedAt),
            isNotNull(workoutSessions.endedAt),
          ),
        ),
      db
        .select({ value: count() })
        .from(foodEntries)
        .where(
          and(eq(foodEntries.userId, userId), isNull(foodEntries.deletedAt)),
        ),
      db
        .select({ value: count() })
        .from(coachRuns)
        .where(eq(coachRuns.userId, userId)),
    ]);

  const normalizedSessions: AdminUserSessionSummary[] = sessionRows.map(
    (session) => ({
      ...session,
      status: session.revokedAt
        ? 'revoked'
        : session.expiresAt <= now
          ? 'expired'
          : 'active',
    }),
  );

  return {
    ...user,
    activeSessions: countValue(activeSessionRows[0]?.value),
    completedWorkouts: countValue(workoutRows[0]?.value),
    foodEntries: countValue(foodRows[0]?.value),
    coachRuns: countValue(coachRows[0]?.value),
    sessions: normalizedSessions,
  };
};
