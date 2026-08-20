import { and, count, eq, isNotNull, isNull, lt, max } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { exerciseCatalog } from '../schema/catalog/exercise-catalog.js';
import { foodCache } from '../schema/catalog/food-cache.js';
import { foodCatalog } from '../schema/catalog/food-catalog.js';

export type AdminCatalogCountByKey = {
  key: string;
  count: number;
};

export type AdminCatalogOperationsSnapshot = {
  exercises: {
    total: number;
    custom: number;
    withCategory: number;
    withMuscleGroup: number;
    withInstructions: number;
  };
  foods: {
    total: number;
    withBarcode: number;
    branded: number;
  };
  foodCache: {
    total: number;
    verified: number;
    stale30Days: number;
    latestUpdatedAt: Date | null;
    providerCounts: AdminCatalogCountByKey[];
    confidenceCounts: AdminCatalogCountByKey[];
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminCatalogCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminCatalogOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminCatalogOperationsSnapshot> => {
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    exerciseTotalRows,
    exerciseCustomRows,
    exerciseCategoryRows,
    exerciseMuscleRows,
    exerciseInstructionRows,
    foodTotalRows,
    foodBarcodeRows,
    foodBrandRows,
    cacheTotalRows,
    cacheVerifiedRows,
    cacheStaleRows,
    cacheLatestRows,
    cacheProviderRows,
    cacheConfidenceRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(exerciseCatalog)
      .where(isNull(exerciseCatalog.deletedAt)),
    db
      .select({ value: count() })
      .from(exerciseCatalog)
      .where(
        and(
          isNull(exerciseCatalog.deletedAt),
          eq(exerciseCatalog.isCustom, true),
        ),
      ),
    db
      .select({ value: count() })
      .from(exerciseCatalog)
      .where(
        and(
          isNull(exerciseCatalog.deletedAt),
          isNotNull(exerciseCatalog.category),
        ),
      ),
    db
      .select({ value: count() })
      .from(exerciseCatalog)
      .where(
        and(
          isNull(exerciseCatalog.deletedAt),
          isNotNull(exerciseCatalog.muscleGroup),
        ),
      ),
    db
      .select({ value: count() })
      .from(exerciseCatalog)
      .where(
        and(
          isNull(exerciseCatalog.deletedAt),
          isNotNull(exerciseCatalog.instructions),
        ),
      ),
    db
      .select({ value: count() })
      .from(foodCatalog)
      .where(isNull(foodCatalog.deletedAt)),
    db
      .select({ value: count() })
      .from(foodCatalog)
      .where(
        and(isNull(foodCatalog.deletedAt), isNotNull(foodCatalog.barcode)),
      ),
    db
      .select({ value: count() })
      .from(foodCatalog)
      .where(and(isNull(foodCatalog.deletedAt), isNotNull(foodCatalog.brand))),
    db.select({ value: count() }).from(foodCache),
    db
      .select({ value: count() })
      .from(foodCache)
      .where(eq(foodCache.verified, true)),
    db
      .select({ value: count() })
      .from(foodCache)
      .where(lt(foodCache.updatedAt, thirtyDaysAgo)),
    db.select({ value: max(foodCache.updatedAt) }).from(foodCache),
    db
      .select({ key: foodCache.sourceProvider, value: count() })
      .from(foodCache)
      .groupBy(foodCache.sourceProvider),
    db
      .select({ key: foodCache.confidence, value: count() })
      .from(foodCache)
      .groupBy(foodCache.confidence),
  ]);

  return {
    exercises: {
      total: countValue(exerciseTotalRows[0]?.value),
      custom: countValue(exerciseCustomRows[0]?.value),
      withCategory: countValue(exerciseCategoryRows[0]?.value),
      withMuscleGroup: countValue(exerciseMuscleRows[0]?.value),
      withInstructions: countValue(exerciseInstructionRows[0]?.value),
    },
    foods: {
      total: countValue(foodTotalRows[0]?.value),
      withBarcode: countValue(foodBarcodeRows[0]?.value),
      branded: countValue(foodBrandRows[0]?.value),
    },
    foodCache: {
      total: countValue(cacheTotalRows[0]?.value),
      verified: countValue(cacheVerifiedRows[0]?.value),
      stale30Days: countValue(cacheStaleRows[0]?.value),
      latestUpdatedAt: cacheLatestRows[0]?.value ?? null,
      providerCounts: normalizeCounts(cacheProviderRows),
      confidenceCounts: normalizeCounts(cacheConfidenceRows),
    },
  };
};
