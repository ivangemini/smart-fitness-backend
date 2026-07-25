import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  nutritionLibraryItems,
  type NutritionLibraryItemRow,
} from '../schema/fitness/nutrition-library-items.js';

export type NutritionLibraryItemKind = 'custom' | 'provider-favorite';

export type UpsertNutritionLibraryItemInput = {
  userId: string;
  libraryId: string;
  kind: NutritionLibraryItemKind;
  name: string;
  snapshot: Record<string, unknown>;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteNutritionLibraryItemInput = {
  userId: string;
  libraryId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class NutritionLibraryItemRepository extends BaseRepository {
  async getByLibraryId(
    userId: string,
    libraryId: string,
  ): Promise<NutritionLibraryItemRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(nutritionLibraryItems)
        .where(
          and(
            eq(nutritionLibraryItems.userId, userId),
            eq(nutritionLibraryItems.libraryId, libraryId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load nutrition library item');
  }

  async upsert(
    input: UpsertNutritionLibraryItemInput,
  ): Promise<NutritionLibraryItemRow> {
    return this.execute(async () => {
      const existing = await this.getByLibraryId(input.userId, input.libraryId);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        libraryId: input.libraryId,
        kind: input.kind,
        name: input.name,
        snapshot: input.snapshot,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(nutritionLibraryItems)
          .values({ ...values, createdAt: input.createdAt ?? updatedAt })
          .returning();
        if (!created) {
          throw new Error('Nutrition library insert returned no row');
        }
        return created;
      }

      const [updated] = await this.db
        .update(nutritionLibraryItems)
        .set(values)
        .where(
          and(
            eq(nutritionLibraryItems.userId, input.userId),
            eq(nutritionLibraryItems.libraryId, input.libraryId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error('Nutrition library update returned no row');
      }
      return updated;
    }, 'Failed to upsert nutrition library item');
  }

  async softDelete(
    input: DeleteNutritionLibraryItemInput,
  ): Promise<NutritionLibraryItemRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(nutritionLibraryItems)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(nutritionLibraryItems.userId, input.userId),
            eq(nutritionLibraryItems.libraryId, input.libraryId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete nutrition library item');
  }
}
