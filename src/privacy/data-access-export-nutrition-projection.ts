import type { DataAccessExportNutritionRecords } from '../repositories/data-access-export-nutrition-repository.js';

export const DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION =
  1 as const;
export const DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID =
  'nutrition_and_meal_data' as const;

export type DataAccessExportNutritionProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID;
  foodEntries: readonly {
    name: string;
    brandName: string | null;
    source: string;
    consumedAt: string;
    mealType: string;
    quantity: number;
    unit: string;
    calories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatGrams: number;
    notes: string | null;
    recordedAt: string;
  }[];
  mealTemplates: readonly {
    name: string;
    createdAt: string;
    updatedAt: string;
    items: readonly {
      name: string;
      date: string;
      mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
      brandName: string | null;
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      source: string;
      servingSize: number | null;
      servingUnit: string | null;
      quantity: number | null;
      createdAt: string;
    }[];
  }[];
  nutritionTargets: readonly {
    effectiveFrom: string;
    effectiveTo: string | null;
    calories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatGrams: number;
    fiberGrams: number | null;
    waterMl: number | null;
    recordedAt: string;
  }[];
  libraryItems: readonly {
    kind: 'custom' | 'provider-favorite';
    name: string;
    brandName: string | null;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    servingSize: number;
    servingUnit: string;
    quantity: string;
    source: string;
    savedAt: string;
    updatedAt: string;
    recordedAt: string;
  }[];
};

export const projectDataAccessExportNutrition = (
  records: DataAccessExportNutritionRecords,
): DataAccessExportNutritionProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID,
  foodEntries: records.foodEntries.map((entry) => ({
    name: entry.name,
    brandName: entry.brandName,
    source: entry.source,
    consumedAt: entry.consumedAt.toISOString(),
    mealType: entry.mealType,
    quantity: entry.quantity,
    unit: entry.unit,
    calories: entry.calories,
    proteinGrams: entry.proteinGrams,
    carbsGrams: entry.carbsGrams,
    fatGrams: entry.fatGrams,
    notes: entry.notes,
    recordedAt: entry.createdAt.toISOString(),
  })),
  mealTemplates: records.mealTemplates.map((template) => ({
    name: template.name,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
    items: template.items.map((item) => ({
      name: item.name,
      date: item.date,
      mealType: item.mealType,
      brandName: item.brandName,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fats: item.fats,
      source: item.source,
      servingSize: item.servingSize,
      servingUnit: item.servingUnit,
      quantity: item.quantity,
      createdAt: item.createdAt.toISOString(),
    })),
  })),
  nutritionTargets: records.nutritionTargets.map((target) => ({
    effectiveFrom: target.effectiveFrom.toISOString(),
    effectiveTo: target.effectiveTo?.toISOString() ?? null,
    calories: target.calories,
    proteinGrams: target.proteinGrams,
    carbsGrams: target.carbsGrams,
    fatGrams: target.fatGrams,
    fiberGrams: target.fiberGrams,
    waterMl: target.waterMl,
    recordedAt: target.createdAt.toISOString(),
  })),
  libraryItems: records.libraryItems.map((item) => ({
    kind: item.kind,
    name: item.name,
    brandName: item.brandName,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fats: item.fats,
    servingSize: item.servingSize,
    servingUnit: item.servingUnit,
    quantity: item.quantity,
    source: item.source,
    savedAt: item.savedAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    recordedAt: item.createdAt.toISOString(),
  })),
});
