import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  mealTemplates,
  type MealTemplateRow,
} from '../schema/fitness/meal-templates.js';
import type { FoodEntrySource } from '../schema/fitness/food-entries.js';

export type MealTemplateAttributionSnapshot = {
  provider: string;
  text: string;
  url?: string | undefined;
};

export type MealTemplateItemSnapshot = {
  id: string;
  name: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  brandName?: string | undefined;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  baseCalories?: number | undefined;
  baseProtein?: number | undefined;
  baseCarbs?: number | undefined;
  baseFats?: number | undefined;
  source: FoodEntrySource;
  externalId?: string | undefined;
  attribution?: MealTemplateAttributionSnapshot | undefined;
  servingSize?: number | undefined;
  servingUnit?: string | undefined;
  quantity?: number | undefined;
  createdAt: string;
};

export type MealTemplateSnapshot = {
  schemaVersion: 1;
  items: MealTemplateItemSnapshot[];
};

export type UpsertMealTemplateInput = {
  id: string;
  userId: string;
  name: string;
  snapshot: MealTemplateSnapshot;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteMealTemplateInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class MealTemplateRepository extends BaseRepository {
  async getById(id: string): Promise<MealTemplateRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(mealTemplates)
        .where(eq(mealTemplates.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load meal template');
  }

  async upsert(input: UpsertMealTemplateInput): Promise<MealTemplateRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        name: input.name,
        itemCount: input.snapshot.items.length,
        templateData: input.snapshot,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(mealTemplates)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) throw new Error('Meal template insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(mealTemplates)
        .set(values)
        .where(
          and(
            eq(mealTemplates.id, input.id),
            eq(mealTemplates.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('Meal template update returned no row');
      return updated;
    }, 'Failed to upsert meal template');
  }

  async softDelete(
    input: DeleteMealTemplateInput,
  ): Promise<MealTemplateRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(mealTemplates)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(mealTemplates.id, input.id),
            eq(mealTemplates.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete meal template');
  }
}
