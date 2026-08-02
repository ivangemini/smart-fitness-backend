import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  foodEntries,
  type FoodEntryData,
  type FoodEntryRow,
  type FoodEntrySource,
} from '../schema/fitness/food-entries.js';

export type UpsertFoodEntryInput = {
  id: string;
  userId: string;
  name: string;
  brandName?: string | null;
  source: FoodEntrySource;
  externalId?: string | null;
  consumedAt: Date;
  mealType: string;
  quantity: number;
  unit: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  notes?: string | null;
  entryData: FoodEntryData;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteFoodEntryInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class FoodEntryRepository extends BaseRepository {
  async getById(id: string): Promise<FoodEntryRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(foodEntries)
        .where(eq(foodEntries.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load food entry');
  }

  async upsert(input: UpsertFoodEntryInput): Promise<FoodEntryRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        name: input.name,
        brandName: input.brandName ?? null,
        source: input.source,
        externalId: input.externalId ?? null,
        consumedAt: input.consumedAt,
        mealType: input.mealType,
        quantity: input.quantity,
        unit: input.unit,
        calories: input.calories,
        proteinGrams: input.proteinGrams,
        carbsGrams: input.carbsGrams,
        fatGrams: input.fatGrams,
        notes: input.notes ?? null,
        entryData: input.entryData,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(foodEntries)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) {
          throw new Error('Food entry insert returned no row');
        }
        return created;
      }

      const [updated] = await this.db
        .update(foodEntries)
        .set(values)
        .where(
          and(
            eq(foodEntries.id, input.id),
            eq(foodEntries.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error('Food entry update returned no row');
      }
      return updated;
    }, 'Failed to upsert food entry');
  }

  async softDelete(input: DeleteFoodEntryInput): Promise<FoodEntryRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(foodEntries)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(foodEntries.id, input.id),
            eq(foodEntries.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete food entry');
  }
}
