import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { mealTemplates } from '../schema/fitness/meal-templates.js';
import { nutritionLibraryItems } from '../schema/fitness/nutrition-library-items.js';
import { nutritionTargets } from '../schema/fitness/nutrition-targets.js';
import { users } from '../schema/users.js';
import {
  assertValidFoodEntryData,
  parseMealTemplateSnapshot,
  parseNutritionLibrarySnapshot,
  type ParsedMealTemplateItem,
  type ParsedNutritionLibraryItem,
} from './data-access-export-nutrition-snapshot-parser.js';

export const DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES = 1_000 as const;
export const DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS = 500 as const;

export type DataAccessExportFoodEntryRecord = {
  name: string;
  brandName: string | null;
  source: string;
  consumedAt: Date;
  mealType: string;
  quantity: number;
  unit: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  notes: string | null;
  createdAt: Date;
};

export type DataAccessExportMealTemplateRecord = {
  name: string;
  items: readonly ParsedMealTemplateItem[];
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportNutritionTargetRecord = {
  effectiveFrom: Date;
  effectiveTo: Date | null;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number | null;
  waterMl: number | null;
  createdAt: Date;
};

export type DataAccessExportNutritionLibraryRecord =
  ParsedNutritionLibraryItem & {
    createdAt: Date;
  };

export type DataAccessExportNutritionRecords = {
  foodEntries: readonly DataAccessExportFoodEntryRecord[];
  mealTemplates: readonly DataAccessExportMealTemplateRecord[];
  nutritionTargets: readonly DataAccessExportNutritionTargetRecord[];
  libraryItems: readonly DataAccessExportNutritionLibraryRecord[];
};

const assertBound = (
  actual: number,
  maximum: number,
  field: string,
): void => {
  if (actual <= maximum) return;
  throw new ValidationRepositoryError('Data export nutrition record limit exceeded', {
    [field]: maximum,
  });
};

export class DataAccessExportNutritionRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportNutritionRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );

          const [owner] = await transaction
            .select({ activeOwner: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const foodRows = await transaction
            .select({
              name: foodEntries.name,
              brandName: foodEntries.brandName,
              source: foodEntries.source,
              consumedAt: foodEntries.consumedAt,
              mealType: foodEntries.mealType,
              quantity: foodEntries.quantity,
              unit: foodEntries.unit,
              calories: foodEntries.calories,
              proteinGrams: foodEntries.proteinGrams,
              carbsGrams: foodEntries.carbsGrams,
              fatGrams: foodEntries.fatGrams,
              notes: foodEntries.notes,
              entryData: foodEntries.entryData,
              createdAt: foodEntries.createdAt,
            })
            .from(foodEntries)
            .where(
              and(
                eq(foodEntries.userId, ownerUserId),
                isNull(foodEntries.deletedAt),
              ),
            )
            .orderBy(
              asc(foodEntries.consumedAt),
              asc(foodEntries.createdAt),
              asc(foodEntries.name),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES + 1);
          assertBound(
            foodRows.length,
            DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES,
            'maxFoodEntries',
          );
          const safeFoodEntries = foodRows.map(({ entryData, ...row }) => {
            assertValidFoodEntryData(entryData);
            return row;
          });

          const templateRows = await transaction
            .select({
              name: mealTemplates.name,
              itemCount: mealTemplates.itemCount,
              templateData: mealTemplates.templateData,
              createdAt: mealTemplates.createdAt,
              updatedAt: mealTemplates.updatedAt,
            })
            .from(mealTemplates)
            .where(
              and(
                eq(mealTemplates.userId, ownerUserId),
                isNull(mealTemplates.deletedAt),
              ),
            )
            .orderBy(
              asc(mealTemplates.createdAt),
              asc(mealTemplates.name),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES + 1);
          assertBound(
            templateRows.length,
            DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES,
            'maxMealTemplates',
          );
          const safeTemplates = templateRows.map(
            ({ itemCount, templateData, ...row }) => ({
              ...row,
              items: parseMealTemplateSnapshot(templateData, itemCount),
            }),
          );

          const targetRows = await transaction
            .select({
              effectiveFrom: nutritionTargets.effectiveFrom,
              effectiveTo: nutritionTargets.effectiveTo,
              calories: nutritionTargets.calories,
              proteinGrams: nutritionTargets.proteinGrams,
              carbsGrams: nutritionTargets.carbsGrams,
              fatGrams: nutritionTargets.fatGrams,
              fiberGrams: nutritionTargets.fiberGrams,
              waterMl: nutritionTargets.waterMl,
              createdAt: nutritionTargets.createdAt,
            })
            .from(nutritionTargets)
            .where(
              and(
                eq(nutritionTargets.userId, ownerUserId),
                isNull(nutritionTargets.deletedAt),
              ),
            )
            .orderBy(
              asc(nutritionTargets.effectiveFrom),
              asc(nutritionTargets.createdAt),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS + 1);
          assertBound(
            targetRows.length,
            DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS,
            'maxNutritionTargets',
          );

          const libraryRows = await transaction
            .select({
              kind: nutritionLibraryItems.kind,
              name: nutritionLibraryItems.name,
              snapshot: nutritionLibraryItems.snapshot,
              createdAt: nutritionLibraryItems.createdAt,
            })
            .from(nutritionLibraryItems)
            .where(
              and(
                eq(nutritionLibraryItems.userId, ownerUserId),
                isNull(nutritionLibraryItems.deletedAt),
              ),
            )
            .orderBy(
              asc(nutritionLibraryItems.createdAt),
              asc(nutritionLibraryItems.kind),
              asc(nutritionLibraryItems.name),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS + 1);
          assertBound(
            libraryRows.length,
            DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS,
            'maxNutritionLibraryItems',
          );
          const safeLibraryItems = libraryRows.map(
            ({ kind, name, snapshot, createdAt }) => ({
              ...parseNutritionLibrarySnapshot(snapshot, kind, name),
              createdAt,
            }),
          );

          return {
            foodEntries: safeFoodEntries,
            mealTemplates: safeTemplates,
            nutritionTargets: targetRows,
            libraryItems: safeLibraryItems,
          };
        }),
      'Failed to load data export nutrition projection',
    );
  }
}
