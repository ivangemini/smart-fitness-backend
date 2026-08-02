import { createHash } from 'node:crypto';

import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { workoutSessionExercises } from '../schema/fitness/workout-session-exercises.js';
import {
  workoutSessions,
  type WorkoutSessionRow,
} from '../schema/fitness/workout-sessions.js';
import { workoutSets } from '../schema/fitness/workout-sets.js';

export type NormalizedWorkoutSetInput = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  completed?: boolean;
  targetRpe?: number;
  actualRpe?: number;
};

export type UpsertWorkoutSessionInput = {
  id: string;
  userId: string;
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  status: string;
  notes?: string | null;
  sessionData: Record<string, unknown> & { sets?: NormalizedWorkoutSetInput[] };
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteWorkoutSessionInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

const createStableUuid = (value: string): string => {
  const bytes = createHash('sha256').update(value).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

export class WorkoutSessionRepository extends BaseRepository {
  async getById(id: string): Promise<WorkoutSessionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(workoutSessions)
        .where(eq(workoutSessions.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load workout session');
  }

  private async replaceNormalizedSets(
    input: UpsertWorkoutSessionInput,
    updatedAt: Date,
  ): Promise<void> {
    await this.db
      .delete(workoutSets)
      .where(eq(workoutSets.workoutSessionId, input.id));
    await this.db
      .delete(workoutSessionExercises)
      .where(eq(workoutSessionExercises.workoutSessionId, input.id));

    const sets = input.sessionData.sets ?? [];
    const exerciseOrder = new Map<string, number>();
    const exerciseNames = new Map<string, string>();
    for (const set of sets) {
      if (!exerciseOrder.has(set.exerciseId)) {
        exerciseOrder.set(set.exerciseId, exerciseOrder.size);
        exerciseNames.set(set.exerciseId, set.exerciseName);
      }
    }

    const exerciseRows = [...exerciseOrder.entries()].map(
      ([exerciseId, order]) => ({
        id: createStableUuid(`${input.id}:exercise:${exerciseId}`),
        userId: input.userId,
        workoutSessionId: input.id,
        exerciseId,
        exerciseName: exerciseNames.get(exerciseId) ?? exerciseId,
        exerciseOrder: order,
        createdAt: input.createdAt ?? updatedAt,
        updatedAt,
      }),
    );

    if (exerciseRows.length > 0) {
      await this.db.insert(workoutSessionExercises).values(exerciseRows);
    }

    const exerciseRowIds = new Map(
      exerciseRows.map((exercise) => [exercise.exerciseId, exercise.id]),
    );
    const setOrderByExercise = new Map<string, number>();
    const setRows = sets.map((set) => {
      const setOrder = setOrderByExercise.get(set.exerciseId) ?? 0;
      setOrderByExercise.set(set.exerciseId, setOrder + 1);
      const workoutSessionExerciseId = exerciseRowIds.get(set.exerciseId);
      if (!workoutSessionExerciseId) {
        throw new Error(
          `Missing normalized exercise row for ${set.exerciseId}`,
        );
      }

      return {
        id: set.id,
        userId: input.userId,
        workoutSessionId: input.id,
        workoutSessionExerciseId,
        exerciseId: set.exerciseId,
        exerciseName: set.exerciseName,
        setOrder,
        weight: set.weight,
        reps: set.reps,
        completed: set.completed !== false,
        targetRpe: set.targetRpe ?? null,
        actualRpe: set.actualRpe ?? null,
        createdAt: input.createdAt ?? updatedAt,
        updatedAt,
      };
    });

    if (setRows.length > 0) {
      await this.db.insert(workoutSets).values(setRows);
    }
  }

  async upsert(input: UpsertWorkoutSessionInput): Promise<WorkoutSessionRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      let row: WorkoutSessionRow;

      if (!existing) {
        const [created] = await this.db
          .insert(workoutSessions)
          .values({
            id: input.id,
            userId: input.userId,
            workoutTemplateId: null,
            startedAt: input.startedAt,
            endedAt: input.endedAt,
            durationMinutes: input.durationMinutes,
            status: input.status,
            notes: input.notes ?? null,
            sessionData: input.sessionData,
            deviceId: input.deviceId ?? null,
            updatedBy: input.userId,
            revision: BigInt(input.revision),
            createdAt: input.createdAt ?? updatedAt,
            updatedAt,
            deletedAt: null,
          })
          .returning();

        if (!created) {
          throw new Error('Workout session insert returned no row');
        }
        row = created;
      } else {
        const [updated] = await this.db
          .update(workoutSessions)
          .set({
            startedAt: input.startedAt,
            endedAt: input.endedAt,
            durationMinutes: input.durationMinutes,
            status: input.status,
            notes: input.notes ?? null,
            sessionData: input.sessionData,
            deviceId: input.deviceId ?? null,
            updatedBy: input.userId,
            revision: BigInt(input.revision),
            updatedAt,
            deletedAt: null,
          })
          .where(
            and(
              eq(workoutSessions.id, input.id),
              eq(workoutSessions.userId, input.userId),
            ),
          )
          .returning();

        if (!updated) {
          throw new Error('Workout session update returned no row');
        }
        row = updated;
      }

      await this.replaceNormalizedSets(input, updatedAt);
      return row;
    }, 'Failed to upsert workout session');
  }

  async softDelete(
    input: DeleteWorkoutSessionInput,
  ): Promise<WorkoutSessionRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(workoutSessions)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(workoutSessions.id, input.id),
            eq(workoutSessions.userId, input.userId),
          ),
        )
        .returning();

      if (updated) {
        await this.db
          .delete(workoutSets)
          .where(eq(workoutSets.workoutSessionId, input.id));
        await this.db
          .delete(workoutSessionExercises)
          .where(eq(workoutSessionExercises.workoutSessionId, input.id));
      }

      return updated ?? null;
    }, 'Failed to delete workout session');
  }
}
