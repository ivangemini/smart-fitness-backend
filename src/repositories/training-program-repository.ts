import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  trainingPrograms,
  type TrainingProgramRow,
} from '../schema/fitness/training-programs.js';

export type TrainingProgramDaySnapshot = {
  id: string;
  weekday:
    | 'monday'
    | 'tuesday'
    | 'wednesday'
    | 'thursday'
    | 'friday'
    | 'saturday'
    | 'sunday';
  workoutTemplateId?: string | undefined;
  workoutTemplateName?: string | undefined;
  notes?: string | undefined;
  restDay?: boolean | undefined;
};

export type TrainingProgramProgressionSnapshot = {
  targetReps?: number | undefined;
  targetWeight?: number | undefined;
  rir?: number | undefined;
  strategy?: string | undefined;
};

export type TrainingProgramSnapshot = {
  schemaVersion: 1;
  days: TrainingProgramDaySnapshot[];
  progression?: TrainingProgramProgressionSnapshot | undefined;
  isCustom: boolean;
  metadata?: Record<string, unknown> | undefined;
};

export type UpsertTrainingProgramInput = {
  id: string;
  userId: string;
  name: string;
  description?: string | null;
  goal: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  durationWeeks: number;
  cadencePerWeek: number;
  snapshot: TrainingProgramSnapshot;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteTrainingProgramInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class TrainingProgramRepository extends BaseRepository {
  async getById(id: string): Promise<TrainingProgramRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainingPrograms)
        .where(eq(trainingPrograms.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load training program');
  }

  async upsert(input: UpsertTrainingProgramInput): Promise<TrainingProgramRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        name: input.name,
        description: input.description ?? null,
        goal: input.goal,
        difficulty: input.difficulty,
        durationWeeks: input.durationWeeks,
        isActive: true,
        programData: {
          ...input.snapshot,
          cadencePerWeek: input.cadencePerWeek,
        },
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(trainingPrograms)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created)
          throw new Error('Training program insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(trainingPrograms)
        .set(values)
        .where(
          and(
            eq(trainingPrograms.id, input.id),
            eq(trainingPrograms.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('Training program update returned no row');
      return updated;
    }, 'Failed to upsert training program');
  }

  async softDelete(
    input: DeleteTrainingProgramInput,
  ): Promise<TrainingProgramRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(trainingPrograms)
        .set({
          isActive: false,
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(trainingPrograms.id, input.id),
            eq(trainingPrograms.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete training program');
  }
}
