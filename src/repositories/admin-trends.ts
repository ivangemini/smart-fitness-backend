import { and, count, gte, isNotNull, isNull, sql } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { coachRuns } from '../schema/coach/coach-runs.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { labDocuments } from '../schema/labs.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';

export type AdminActivityTrendDay = {
  date: string;
  newUsers: number;
  completedWorkouts: number;
  foodEntries: number;
  coachRuns: number;
  labDocuments: number;
  socialPosts: number;
};

type DayCount = {
  day: string;
  value: number | bigint;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 14;

const utcDayStart = (now: Date): Date =>
  new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - (TREND_DAYS - 1),
    ),
  );

const emptyTrend = (start: Date): AdminActivityTrendDay[] =>
  Array.from({ length: TREND_DAYS }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return {
      date,
      newUsers: 0,
      completedWorkouts: 0,
      foodEntries: 0,
      coachRuns: 0,
      labDocuments: 0,
      socialPosts: 0,
    };
  });

const applyCounts = (
  trend: AdminActivityTrendDay[],
  rows: readonly DayCount[],
  key: Exclude<keyof AdminActivityTrendDay, 'date'>,
): void => {
  const byDate = new Map(trend.map((day) => [day.date, day]));
  for (const row of rows) {
    const day = byDate.get(row.day);
    if (day) day[key] = Number(row.value ?? 0);
  }
};

export const getAdminActivityTrend = async (
  db: Database,
  now = new Date(),
): Promise<AdminActivityTrendDay[]> => {
  const start = utcDayStart(now);
  const userDay = sql<string>`to_char(${users.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const workoutDay = sql<string>`to_char(${workoutSessions.startedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const foodDay = sql<string>`to_char(${foodEntries.consumedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const coachDay = sql<string>`to_char(${coachRuns.requestedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const labDay = sql<string>`to_char(${labDocuments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const socialDay = sql<string>`to_char(${socialWorkoutPosts.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;

  const [userRows, workoutRows, foodRows, coachRows, labRows, socialRows] =
    await Promise.all([
      db
        .select({ day: userDay, value: count() })
        .from(users)
        .where(and(isNull(users.deletedAt), gte(users.createdAt, start)))
        .groupBy(userDay),
      db
        .select({ day: workoutDay, value: count() })
        .from(workoutSessions)
        .where(
          and(
            isNull(workoutSessions.deletedAt),
            isNotNull(workoutSessions.endedAt),
            gte(workoutSessions.startedAt, start),
          ),
        )
        .groupBy(workoutDay),
      db
        .select({ day: foodDay, value: count() })
        .from(foodEntries)
        .where(
          and(
            isNull(foodEntries.deletedAt),
            gte(foodEntries.consumedAt, start),
          ),
        )
        .groupBy(foodDay),
      db
        .select({ day: coachDay, value: count() })
        .from(coachRuns)
        .where(gte(coachRuns.requestedAt, start))
        .groupBy(coachDay),
      db
        .select({ day: labDay, value: count() })
        .from(labDocuments)
        .where(gte(labDocuments.createdAt, start))
        .groupBy(labDay),
      db
        .select({ day: socialDay, value: count() })
        .from(socialWorkoutPosts)
        .where(
          and(
            isNull(socialWorkoutPosts.deletedAt),
            gte(socialWorkoutPosts.createdAt, start),
          ),
        )
        .groupBy(socialDay),
    ]);

  const trend = emptyTrend(start);
  applyCounts(trend, userRows, 'newUsers');
  applyCounts(trend, workoutRows, 'completedWorkouts');
  applyCounts(trend, foodRows, 'foodEntries');
  applyCounts(trend, coachRows, 'coachRuns');
  applyCounts(trend, labRows, 'labDocuments');
  applyCounts(trend, socialRows, 'socialPosts');
  return trend;
};
