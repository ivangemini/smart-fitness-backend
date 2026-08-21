import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  isNotNull,
  isNull,
  max,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { coachRuns } from '../schema/coach/coach-runs.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { knowledgeLearningStates } from '../schema/knowledge/index.js';
import { labDocuments } from '../schema/labs.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';

export type AdminProductDomainAnalytics = {
  eventsLast7Days: number;
  eventsLast30Days: number;
  uniqueUsersLast30Days: number;
  newUserActivationLast30Days: number;
  latestActivityAt: Date | null;
};

export type AdminProductAnalyticsSnapshot = {
  newUsersLast30Days: number;
  workouts: AdminProductDomainAnalytics;
  nutrition: AdminProductDomainAnalytics;
  coach: AdminProductDomainAnalytics;
  labs: AdminProductDomainAnalytics;
  social: AdminProductDomainAnalytics;
  knowledge: AdminProductDomainAnalytics;
};

const countValue = (value: unknown): number => Number(value ?? 0);

export const getAdminProductAnalyticsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminProductAnalyticsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    newUserRows,
    workout7Rows,
    workout30Rows,
    workoutUserRows,
    workoutActivationRows,
    workoutLatestRows,
    food7Rows,
    food30Rows,
    foodUserRows,
    foodActivationRows,
    foodLatestRows,
    coach7Rows,
    coach30Rows,
    coachUserRows,
    coachActivationRows,
    coachLatestRows,
    lab7Rows,
    lab30Rows,
    labUserRows,
    labActivationRows,
    labLatestRows,
    social7Rows,
    social30Rows,
    socialUserRows,
    socialActivationRows,
    socialLatestRows,
    knowledge7Rows,
    knowledge30Rows,
    knowledgeUserRows,
    knowledgeActivationRows,
    knowledgeLatestRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(users)
      .where(and(isNull(users.deletedAt), gte(users.createdAt, thirtyDaysAgo))),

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
      .from(workoutSessions)
      .where(
        and(
          isNull(workoutSessions.deletedAt),
          isNotNull(workoutSessions.endedAt),
          gte(workoutSessions.startedAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(workoutSessions.userId) })
      .from(workoutSessions)
      .where(
        and(
          isNull(workoutSessions.deletedAt),
          isNotNull(workoutSessions.endedAt),
          gte(workoutSessions.startedAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(workoutSessions.userId) })
      .from(workoutSessions)
      .innerJoin(users, eq(workoutSessions.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          isNull(workoutSessions.deletedAt),
          isNotNull(workoutSessions.endedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(workoutSessions.startedAt, users.createdAt),
        ),
      ),
    db
      .select({ value: max(workoutSessions.startedAt) })
      .from(workoutSessions)
      .where(
        and(
          isNull(workoutSessions.deletedAt),
          isNotNull(workoutSessions.endedAt),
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
      .from(foodEntries)
      .where(
        and(
          isNull(foodEntries.deletedAt),
          gte(foodEntries.consumedAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(foodEntries.userId) })
      .from(foodEntries)
      .where(
        and(
          isNull(foodEntries.deletedAt),
          gte(foodEntries.consumedAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(foodEntries.userId) })
      .from(foodEntries)
      .innerJoin(users, eq(foodEntries.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          isNull(foodEntries.deletedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(foodEntries.consumedAt, users.createdAt),
        ),
      ),
    db
      .select({ value: max(foodEntries.consumedAt) })
      .from(foodEntries)
      .where(isNull(foodEntries.deletedAt)),

    db
      .select({ value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(coachRuns.userId) })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(coachRuns.userId) })
      .from(coachRuns)
      .innerJoin(users, eq(coachRuns.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(coachRuns.requestedAt, users.createdAt),
        ),
      ),
    db.select({ value: max(coachRuns.requestedAt) }).from(coachRuns),

    db
      .select({ value: count() })
      .from(labDocuments)
      .where(gte(labDocuments.createdAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(labDocuments)
      .where(gte(labDocuments.createdAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(labDocuments.userId) })
      .from(labDocuments)
      .where(gte(labDocuments.createdAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(labDocuments.userId) })
      .from(labDocuments)
      .innerJoin(users, eq(labDocuments.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(labDocuments.createdAt, users.createdAt),
        ),
      ),
    db.select({ value: max(labDocuments.createdAt) }).from(labDocuments),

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
      .from(socialWorkoutPosts)
      .where(
        and(
          isNull(socialWorkoutPosts.deletedAt),
          gte(socialWorkoutPosts.createdAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(socialWorkoutPosts.userId) })
      .from(socialWorkoutPosts)
      .where(
        and(
          isNull(socialWorkoutPosts.deletedAt),
          gte(socialWorkoutPosts.createdAt, thirtyDaysAgo),
        ),
      ),
    db
      .select({ value: countDistinct(socialWorkoutPosts.userId) })
      .from(socialWorkoutPosts)
      .innerJoin(users, eq(socialWorkoutPosts.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          isNull(socialWorkoutPosts.deletedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(socialWorkoutPosts.createdAt, users.createdAt),
        ),
      ),
    db
      .select({ value: max(socialWorkoutPosts.createdAt) })
      .from(socialWorkoutPosts)
      .where(isNull(socialWorkoutPosts.deletedAt)),

    db
      .select({ value: count() })
      .from(knowledgeLearningStates)
      .where(gte(knowledgeLearningStates.readAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(knowledgeLearningStates)
      .where(gte(knowledgeLearningStates.readAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(knowledgeLearningStates.userId) })
      .from(knowledgeLearningStates)
      .where(gte(knowledgeLearningStates.readAt, thirtyDaysAgo)),
    db
      .select({ value: countDistinct(knowledgeLearningStates.userId) })
      .from(knowledgeLearningStates)
      .innerJoin(users, eq(knowledgeLearningStates.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          gte(users.createdAt, thirtyDaysAgo),
          gte(knowledgeLearningStates.readAt, users.createdAt),
        ),
      ),
    db
      .select({ value: max(knowledgeLearningStates.readAt) })
      .from(knowledgeLearningStates),
  ]);

  return {
    newUsersLast30Days: countValue(newUserRows[0]?.value),
    workouts: {
      eventsLast7Days: countValue(workout7Rows[0]?.value),
      eventsLast30Days: countValue(workout30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(workoutUserRows[0]?.value),
      newUserActivationLast30Days: countValue(workoutActivationRows[0]?.value),
      latestActivityAt: workoutLatestRows[0]?.value ?? null,
    },
    nutrition: {
      eventsLast7Days: countValue(food7Rows[0]?.value),
      eventsLast30Days: countValue(food30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(foodUserRows[0]?.value),
      newUserActivationLast30Days: countValue(foodActivationRows[0]?.value),
      latestActivityAt: foodLatestRows[0]?.value ?? null,
    },
    coach: {
      eventsLast7Days: countValue(coach7Rows[0]?.value),
      eventsLast30Days: countValue(coach30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(coachUserRows[0]?.value),
      newUserActivationLast30Days: countValue(coachActivationRows[0]?.value),
      latestActivityAt: coachLatestRows[0]?.value ?? null,
    },
    labs: {
      eventsLast7Days: countValue(lab7Rows[0]?.value),
      eventsLast30Days: countValue(lab30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(labUserRows[0]?.value),
      newUserActivationLast30Days: countValue(labActivationRows[0]?.value),
      latestActivityAt: labLatestRows[0]?.value ?? null,
    },
    social: {
      eventsLast7Days: countValue(social7Rows[0]?.value),
      eventsLast30Days: countValue(social30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(socialUserRows[0]?.value),
      newUserActivationLast30Days: countValue(socialActivationRows[0]?.value),
      latestActivityAt: socialLatestRows[0]?.value ?? null,
    },
    knowledge: {
      eventsLast7Days: countValue(knowledge7Rows[0]?.value),
      eventsLast30Days: countValue(knowledge30Rows[0]?.value),
      uniqueUsersLast30Days: countValue(knowledgeUserRows[0]?.value),
      newUserActivationLast30Days: countValue(
        knowledgeActivationRows[0]?.value,
      ),
      latestActivityAt: knowledgeLatestRows[0]?.value ?? null,
    },
  };
};
