import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  customExercises,
  type CustomExerciseRow,
} from '../schema/fitness/custom-exercises.js';

export type CustomExerciseDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type CustomExerciseType =
  'compound' | 'isolation' | 'cardio' | 'mobility' | 'skill';

export type CustomExerciseSnapshot = {
  schemaVersion: 1;
  aliases: string[];
  category?: string | undefined;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  movementPattern: string[];
  difficulty: CustomExerciseDifficulty;
  exerciseType: CustomExerciseType;
  unilateral: boolean;
  tags: string[];
  instructions: string[];
  tips: string[];
  commonMistakes: string[];
  estimatedSetupTime?: number | undefined;
  notes?: string | undefined;
  source: 'user' | 'imported' | 'remote';
  favorite: boolean;
  metadata?: Record<string, unknown> | undefined;
};

export type UpsertCustomExerciseInput = {
  id: string;
  userId: string;
  name: string;
  muscleGroup?: string | null;
  snapshot: CustomExerciseSnapshot;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteCustomExerciseInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class CustomExerciseRepository extends BaseRepository {
  async getById(id: string): Promise<CustomExerciseRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(customExercises)
        .where(eq(customExercises.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load custom exercise');
  }

  async upsert(input: UpsertCustomExerciseInput): Promise<CustomExerciseRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        name: input.name,
        muscleGroup: input.muscleGroup ?? null,
        isCustom: true,
        exerciseData: input.snapshot,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(customExercises)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) throw new Error('Custom exercise insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(customExercises)
        .set(values)
        .where(
          and(
            eq(customExercises.id, input.id),
            eq(customExercises.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('Custom exercise update returned no row');
      return updated;
    }, 'Failed to upsert custom exercise');
  }

  async softDelete(
    input: DeleteCustomExerciseInput,
  ): Promise<CustomExerciseRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(customExercises)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(customExercises.id, input.id),
            eq(customExercises.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete custom exercise');
  }
}
