import {
  and,
  asc,
  count,
  desc,
  gt,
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
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { knowledgeLearningStates } from '../schema/knowledge/index.js';
import { labDocuments } from '../schema/labs.js';
import { sessions } from '../schema/sessions.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';
import type { AdminUserPage, AdminUsersSort } from './admin.js';

export type AdminUsersActivity =
  | 'all'
  | 'active_session'
  | 'has_workouts'
  | 'no_workouts'
  | 'has_coach'
  | 'has_labs'
  | 'has_social'
  | 'has_learning';

const countValue = (value: unknown): number => Number(value ?? 0);

export const listAdminUsersFiltered = async (
  db: Database,
  input: {
    limit: number;
    offset: number;
    query?: string;
    sort?: AdminUsersSort;
    activity?: AdminUsersActivity;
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
  const activeSessionCondition = sql<boolean>`exists (
    select 1
    from ${sessions}
    where ${sessions.userId} = ${users.id}
      and ${sessions.deletedAt} is null
      and ${sessions.revokedAt} is null
      and ${sessions.expiresAt} > ${now}
  )`;
  const completedWorkoutCondition = sql<boolean>`exists (
    select 1
    from ${workoutSessions}
    where ${workoutSessions.userId} = ${users.id}
      and ${workoutSessions.deletedAt} is null
      and ${workoutSessions.endedAt} is not null
  )`;
  const coachCondition = sql<boolean>`exists (
    select 1
    from ${coachRuns}
    where ${coachRuns.userId} = ${users.id}
  )`;
  const labsCondition = sql<boolean>`exists (
    select 1
    from ${labDocuments}
    where ${labDocuments.userId} = ${users.id}
  )`;
  const socialCondition = sql<boolean>`exists (
    select 1
    from ${socialWorkoutPosts}
    where ${socialWorkoutPosts.userId} = ${users.id}
      and ${socialWorkoutPosts.deletedAt} is null
  )`;
  const learningCondition = sql<boolean>`exists (
    select 1
    from ${knowledgeLearningStates}
    where ${knowledgeLearningStates.userId} = ${users.id}
  )`;

  const activityCondition = (() => {
    switch (input.activity) {
      case 'active_session':
        return activeSessionCondition;
      case 'has_workouts':
        return completedWorkoutCondition;
      case 'no_workouts':
        return sql<boolean>`not (${completedWorkoutCondition})`;
      case 'has_coach':
        return coachCondition;
      case 'has_labs':
        return labsCondition;
      case 'has_social':
        return socialCondition;
      case 'has_learning':
        return learningCondition;
      default:
        return undefined;
    }
  })();

  const userCondition = and(
    isNull(users.deletedAt),
    searchCondition,
    activityCondition,
  );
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
