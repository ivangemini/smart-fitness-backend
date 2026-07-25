import type { NutritionAppliedTargetValues } from './nutrition-applied-change-summary.js';

export const buildNutritionTargetSyncPayload = (input: {
  targetId: string;
  targets: NutritionAppliedTargetValues;
  fiberGrams: number | null;
  waterMl: number | null;
  effectiveFrom: Date;
  createdAt: Date;
  updatedAt: Date;
  deviceId: string;
}) => ({
  schemaVersion: 1 as const,
  id: input.targetId,
  calories: input.targets.calories,
  protein: input.targets.protein,
  carbs: input.targets.carbs,
  fats: input.targets.fats,
  ...(input.fiberGrams === null ? {} : { fiber: input.fiberGrams }),
  ...(input.waterMl === null ? {} : { waterMl: input.waterMl }),
  effectiveFrom: input.effectiveFrom.toISOString(),
  createdAt: input.createdAt.toISOString(),
  updatedAt: input.updatedAt.toISOString(),
  deviceId: input.deviceId,
});
