import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  lt,
  max,
  or,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { exerciseCatalog } from '../schema/catalog/exercise-catalog.js';
import { foodCache } from '../schema/catalog/food-cache.js';
import { foodCatalog } from '../schema/catalog/food-catalog.js';

export type AdminCatalogCountByKey = {
  key: string;
  count: number;
};

export type AdminCatalogBrowseKind = 'exercise' | 'food';
export type AdminCatalogBrowseSort = 'name_asc' | 'name_desc' | 'updated_desc';

export type AdminExerciseCatalogBrowseItem = {
  kind: 'exercise';
  id: string;
  name: string;
  category: string | null;
  muscleGroup: string | null;
  equipment: string | null;
  movementPattern: string | null;
  difficulty: string | null;
  exerciseType: string | null;
  isCustom: boolean;
  updatedAt: Date;
};

export type AdminFoodCatalogBrowseItem = {
  kind: 'food';
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  servingSize: number;
  servingUnit: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number | null;
  updatedAt: Date;
};

export type AdminCatalogBrowseItem =
  | AdminExerciseCatalogBrowseItem
  | AdminFoodCatalogBrowseItem;

export type AdminCatalogBrowsePage = {
  total: number;
  items: AdminCatalogBrowseItem[];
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

const exerciseOrder = (sort: AdminCatalogBrowseSort) =>
  sort === 'updated_desc'
    ? [desc(exerciseCatalog.updatedAt), desc(exerciseCatalog.id)]
    : sort === 'name_desc'
      ? [desc(exerciseCatalog.name), desc(exerciseCatalog.id)]
      : [asc(exerciseCatalog.name), asc(exerciseCatalog.id)];

const foodOrder = (sort: AdminCatalogBrowseSort) =>
  sort === 'updated_desc'
    ? [desc(foodCatalog.updatedAt), desc(foodCatalog.id)]
    : sort === 'name_desc'
      ? [desc(foodCatalog.name), desc(foodCatalog.id)]
      : [asc(foodCatalog.name), asc(foodCatalog.id)];

export const listAdminCatalogItems = async (
  db: Database,
  input: {
    kind: AdminCatalogBrowseKind;
    limit: number;
    offset: number;
    query?: string;
    sort: AdminCatalogBrowseSort;
  },
): Promise<AdminCatalogBrowsePage> => {
  const normalizedQuery = input.query?.trim();

  if (input.kind === 'food') {
    const searchCondition = normalizedQuery
      ? or(
          ilike(foodCatalog.name, `%${normalizedQuery}%`),
          ilike(foodCatalog.brand, `%${normalizedQuery}%`),
          ilike(foodCatalog.barcode, `%${normalizedQuery}%`),
        )
      : undefined;
    const condition = and(isNull(foodCatalog.deletedAt), searchCondition);

    const [totalRows, itemRows] = await Promise.all([
      db.select({ value: count() }).from(foodCatalog).where(condition),
      db
        .select({
          id: foodCatalog.id,
          name: foodCatalog.name,
          brand: foodCatalog.brand,
          barcode: foodCatalog.barcode,
          servingSize: foodCatalog.servingSize,
          servingUnit: foodCatalog.servingUnit,
          calories: foodCatalog.calories,
          proteinGrams: foodCatalog.proteinGrams,
          carbsGrams: foodCatalog.carbsGrams,
          fatGrams: foodCatalog.fatGrams,
          fiberGrams: foodCatalog.fiberGrams,
          updatedAt: foodCatalog.updatedAt,
        })
        .from(foodCatalog)
        .where(condition)
        .orderBy(...foodOrder(input.sort))
        .limit(input.limit)
        .offset(input.offset),
    ]);

    return {
      total: countValue(totalRows[0]?.value),
      items: itemRows.map((item) => ({ kind: 'food' as const, ...item })),
    };
  }

  const searchCondition = normalizedQuery
    ? or(
        ilike(exerciseCatalog.name, `%${normalizedQuery}%`),
        ilike(exerciseCatalog.category, `%${normalizedQuery}%`),
        ilike(exerciseCatalog.muscleGroup, `%${normalizedQuery}%`),
        ilike(exerciseCatalog.equipment, `%${normalizedQuery}%`),
      )
    : undefined;
  const condition = and(isNull(exerciseCatalog.deletedAt), searchCondition);

  const [totalRows, itemRows] = await Promise.all([
    db.select({ value: count() }).from(exerciseCatalog).where(condition),
    db
      .select({
        id: exerciseCatalog.id,
        name: exerciseCatalog.name,
        category: exerciseCatalog.category,
        muscleGroup: exerciseCatalog.muscleGroup,
        equipment: exerciseCatalog.equipment,
        movementPattern: exerciseCatalog.movementPattern,
        difficulty: exerciseCatalog.difficulty,
        exerciseType: exerciseCatalog.exerciseType,
        isCustom: exerciseCatalog.isCustom,
        updatedAt: exerciseCatalog.updatedAt,
      })
      .from(exerciseCatalog)
      .where(condition)
      .orderBy(...exerciseOrder(input.sort))
      .limit(input.limit)
      .offset(input.offset),
  ]);

  return {
    total: countValue(totalRows[0]?.value),
    items: itemRows.map((item) => ({ kind: 'exercise' as const, ...item })),
  };
};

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
