import { and, desc, eq, inArray, isNull } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { weightHistory } from '../schema/fitness/weight-history.js';
import { workoutSessionExercises } from '../schema/fitness/workout-session-exercises.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { workoutSets } from '../schema/fitness/workout-sets.js';

export type StrengthContextSessionRecord = {
  id: string;
  revision: bigint;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number | null;
  notes: string | null;
  sessionData: Record<string, unknown> | null;
};

export type StrengthContextSetRecord = {
  id: string;
  workoutSessionId: string;
  exerciseId: string;
  exerciseName: string;
  exerciseOrder: number;
  setOrder: number;
  weight: number;
  reps: number;
  completed: boolean;
  targetRpe: number | null;
  actualRpe: number | null;
};

export type StrengthContextWeightRecord = {
  value: number;
  unit: string;
  measuredAt: Date;
};

export class StrengthContextRepository extends BaseRepository {
  async listRecentCompletedSessions(
    userId: string,
    limit: number,
  ): Promise<StrengthContextSessionRecord[]> {
    return this.execute(
      async () =>
        this.db
          .select({
            id: workoutSessions.id,
            revision: workoutSessions.revision,
            startedAt: workoutSessions.startedAt,
            endedAt: workoutSessions.endedAt,
            durationMinutes: workoutSessions.durationMinutes,
            notes: workoutSessions.notes,
            sessionData: workoutSessions.sessionData,
          })
          .from(workoutSessions)
          .where(
            and(
              eq(workoutSessions.userId, userId),
              eq(workoutSessions.status, 'completed'),
              isNull(workoutSessions.deletedAt),
            ),
          )
          .orderBy(
            desc(workoutSessions.endedAt),
            desc(workoutSessions.startedAt),
          )
          .limit(limit),
      'Failed to load recent completed workout sessions',
    );
  }

  async getCompletedSessionById(
    userId: string,
    sessionId: string,
  ): Promise<StrengthContextSessionRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          id: workoutSessions.id,
          revision: workoutSessions.revision,
          startedAt: workoutSessions.startedAt,
          endedAt: workoutSessions.endedAt,
          durationMinutes: workoutSessions.durationMinutes,
          notes: workoutSessions.notes,
          sessionData: workoutSessions.sessionData,
        })
        .from(workoutSessions)
        .where(
          and(
            eq(workoutSessions.id, sessionId),
            eq(workoutSessions.userId, userId),
            eq(workoutSessions.status, 'completed'),
            isNull(workoutSessions.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load completed workout session');
  }

  async listSetsForSessions(
    userId: string,
    sessionIds: string[],
  ): Promise<StrengthContextSetRecord[]> {
    if (sessionIds.length === 0) {
      return [];
    }

    return this.execute(
      async () =>
        this.db
          .select({
            id: workoutSets.id,
            workoutSessionId: workoutSets.workoutSessionId,
            exerciseId: workoutSets.exerciseId,
            exerciseName: workoutSets.exerciseName,
            exerciseOrder: workoutSessionExercises.exerciseOrder,
            setOrder: workoutSets.setOrder,
            weight: workoutSets.weight,
            reps: workoutSets.reps,
            completed: workoutSets.completed,
            targetRpe: workoutSets.targetRpe,
            actualRpe: workoutSets.actualRpe,
          })
          .from(workoutSets)
          .innerJoin(
            workoutSessionExercises,
            eq(
              workoutSets.workoutSessionExerciseId,
              workoutSessionExercises.id,
            ),
          )
          .where(
            and(
              eq(workoutSets.userId, userId),
              eq(workoutSessionExercises.userId, userId),
              inArray(workoutSets.workoutSessionId, sessionIds),
            ),
          ),
      'Failed to load normalized workout sets',
    );
  }

  async getLatestWeight(
    userId: string,
  ): Promise<StrengthContextWeightRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          value: weightHistory.value,
          unit: weightHistory.unit,
          measuredAt: weightHistory.measuredAt,
        })
        .from(weightHistory)
        .where(
          and(
            eq(weightHistory.userId, userId),
            isNull(weightHistory.deletedAt),
          ),
        )
        .orderBy(desc(weightHistory.measuredAt))
        .limit(1);
      return row ?? null;
    }, 'Failed to load latest body weight');
  }
}
