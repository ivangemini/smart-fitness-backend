import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  nutritionTargets,
  type NutritionTargetRow,
} from '../schema/fitness/nutrition-targets.js';

export type UpsertNutritionTargetInput = {
  id: string;
  userId: string;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number | null;
  waterMl?: number | null;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteNutritionTargetInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class NutritionTargetRepository extends BaseRepository {
  async getById(id: string): Promise<NutritionTargetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(nutritionTargets)
        .where(eq(nutritionTargets.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load nutrition target');
  }

  async upsert(input: UpsertNutritionTargetInput): Promise<NutritionTargetRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        calories: input.calories,
        proteinGrams: input.proteinGrams,
        carbsGrams: input.carbsGrams,
        fatGrams: input.fatGrams,
        fiberGrams: input.fiberGrams ?? null,
        waterMl: input.waterMl ?? null,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(nutritionTargets)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) {
          throw new Error('Nutrition target insert returned no row');
        }
        return created;
      }

      const [updated] = await this.db
        .update(nutritionTargets)
        .set(values)
        .where(
          and(
            eq(nutritionTargets.id, input.id),
            eq(nutritionTargets.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error('Nutrition target update returned no row');
      }
      return updated;
    }, 'Failed to upsert nutrition target');
  }

  async softDelete(
    input: DeleteNutritionTargetInput,
  ): Promise<NutritionTargetRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(nutritionTargets)
        .set({
          effectiveTo: input.deletedAt,
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(nutritionTargets.id, input.id),
            eq(nutritionTargets.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete nutrition target');
  }
}
