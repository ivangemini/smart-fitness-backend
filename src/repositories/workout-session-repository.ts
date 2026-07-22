import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  workoutSessions,
  type WorkoutSessionRow,
} from '../schema/fitness/workout-sessions.js';

export type UpsertWorkoutSessionInput = {
  id: string;
  userId: string;
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  status: string;
  notes?: string | null;
  sessionData: Record<string, unknown>;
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

  async upsert(input: UpsertWorkoutSessionInput): Promise<WorkoutSessionRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();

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
        return created;
      }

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
      return updated;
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
      return updated ?? null;
    }, 'Failed to delete workout session');
  }
}
