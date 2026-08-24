import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  workoutTemplates,
  type WorkoutTemplateRow,
} from '../schema/fitness/workout-templates.js';

export type WorkoutTemplatePrescriptionSet = {
  sourceSetId?: string | undefined;
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  targetRpe: number;
  adjustment?: 'decrease' | 'maintain' | 'increase' | undefined;
  rationaleCode?: string | undefined;
};

export type WorkoutTemplateCoachMetadata = {
  schemaVersion: 1;
  runId: string;
  sourceSessionId: string;
  strategy: 'deload' | 'maintain' | 'progress';
  confirmedAt: string;
};

export type WorkoutTemplateSnapshot = {
  schemaVersion: 1;
  duration: string;
  exercises: Array<{
    id: string;
    name: string;
    muscleGroup?: string | undefined;
    isCustom: boolean;
    createdAt: string;
  }>;
  prescription?: WorkoutTemplatePrescriptionSet[] | undefined;
  coachMetadata?: WorkoutTemplateCoachMetadata | undefined;
  isCustom: boolean;
};

export type UpsertWorkoutTemplateInput = {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  goal?: string;
  difficulty?: string;
  durationWeeks?: number;
  cadencePerWeek?: number;
  snapshot: WorkoutTemplateSnapshot;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteWorkoutTemplateInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class WorkoutTemplateRepository extends BaseRepository {
  async getById(id: string): Promise<WorkoutTemplateRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(workoutTemplates)
        .where(eq(workoutTemplates.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load workout template');
  }

  async upsert(input: UpsertWorkoutTemplateInput): Promise<WorkoutTemplateRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        name: input.title,
        description: input.description ?? null,
        goal: input.goal ?? existing?.goal ?? 'custom',
        difficulty: input.difficulty ?? existing?.difficulty ?? 'custom',
        durationWeeks: input.durationWeeks ?? existing?.durationWeeks ?? 1,
        cadencePerWeek: input.cadencePerWeek ?? existing?.cadencePerWeek ?? 1,
        templateData: input.snapshot,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(workoutTemplates)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created)
          throw new Error('Workout template insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(workoutTemplates)
        .set(values)
        .where(
          and(
            eq(workoutTemplates.id, input.id),
            eq(workoutTemplates.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('Workout template update returned no row');
      return updated;
    }, 'Failed to upsert workout template');
  }

  async softDelete(
    input: DeleteWorkoutTemplateInput,
  ): Promise<WorkoutTemplateRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(workoutTemplates)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(workoutTemplates.id, input.id),
            eq(workoutTemplates.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete workout template');
  }
}
