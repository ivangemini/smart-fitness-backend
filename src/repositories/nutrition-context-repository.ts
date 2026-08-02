import { and, asc, desc, eq, gt, gte, isNull, lt, lte, or } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { fitnessProfiles } from '../schema/fitness/fitness-profiles.js';
import { foodEntries } from '../schema/fitness/food-entries.js';
import { nutritionTargets } from '../schema/fitness/nutrition-targets.js';
import { weightHistory } from '../schema/fitness/weight-history.js';

export type NutritionContextFoodEntryRecord = {
  id: string;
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
};

export type NutritionContextTargetRecord = {
  id: string;
  revision: bigint;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number | null;
  waterMl: number | null;
};

export type NutritionContextWeightRecord = {
  value: number;
  unit: string;
  measuredAt: Date;
};

export type NutritionContextFitnessProfileRecord = {
  id: string;
  revision: bigint;
  dateOfBirth: Date | null;
  calculationSex: string | null;
  heightCm: number | null;
  goal: string | null;
  activityLevel: string | null;
  trainingExperience: string | null;
  trainingDaysPerWeek: number | null;
  targetWeightKg: number | null;
  targetWeeklyWeightChangeKg: number | null;
};

export class NutritionContextRepository extends BaseRepository {
  async listFoodEntries(
    userId: string,
    startInclusive: Date,
    endExclusive: Date,
  ): Promise<NutritionContextFoodEntryRecord[]> {
    return this.execute(
      async () =>
        this.db
          .select({
            id: foodEntries.id,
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
          })
          .from(foodEntries)
          .where(
            and(
              eq(foodEntries.userId, userId),
              isNull(foodEntries.deletedAt),
              gte(foodEntries.consumedAt, startInclusive),
              lt(foodEntries.consumedAt, endExclusive),
            ),
          )
          .orderBy(asc(foodEntries.consumedAt), asc(foodEntries.id)),
      'Failed to load nutrition food entries',
    );
  }

  async getActiveTarget(
    userId: string,
    at: Date,
  ): Promise<NutritionContextTargetRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          id: nutritionTargets.id,
          revision: nutritionTargets.revision,
          effectiveFrom: nutritionTargets.effectiveFrom,
          effectiveTo: nutritionTargets.effectiveTo,
          calories: nutritionTargets.calories,
          proteinGrams: nutritionTargets.proteinGrams,
          carbsGrams: nutritionTargets.carbsGrams,
          fatGrams: nutritionTargets.fatGrams,
          fiberGrams: nutritionTargets.fiberGrams,
          waterMl: nutritionTargets.waterMl,
        })
        .from(nutritionTargets)
        .where(
          and(
            eq(nutritionTargets.userId, userId),
            isNull(nutritionTargets.deletedAt),
            lte(nutritionTargets.effectiveFrom, at),
            or(
              isNull(nutritionTargets.effectiveTo),
              gt(nutritionTargets.effectiveTo, at),
            ),
          ),
        )
        .orderBy(
          desc(nutritionTargets.effectiveFrom),
          desc(nutritionTargets.updatedAt),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load active nutrition target');
  }

  async getLatestWeight(
    userId: string,
    at: Date,
  ): Promise<NutritionContextWeightRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          value: weightHistory.value,
          unit: weightHistory.unit,
          measuredAt: weightHistory.measuredAt,
        })
        .from(weightHistory)
        .where(
          and(
            eq(weightHistory.userId, userId),
            isNull(weightHistory.deletedAt),
            lte(weightHistory.measuredAt, at),
          ),
        )
        .orderBy(desc(weightHistory.measuredAt))
        .limit(1);
      return row ?? null;
    }, 'Failed to load nutrition context body weight');
  }

  async listWeightHistory(
    userId: string,
    startInclusive: Date,
    endExclusive: Date,
  ): Promise<NutritionContextWeightRecord[]> {
    return this.execute(
      async () =>
        this.db
          .select({
            value: weightHistory.value,
            unit: weightHistory.unit,
            measuredAt: weightHistory.measuredAt,
          })
          .from(weightHistory)
          .where(
            and(
              eq(weightHistory.userId, userId),
              isNull(weightHistory.deletedAt),
              gte(weightHistory.measuredAt, startInclusive),
              lt(weightHistory.measuredAt, endExclusive),
            ),
          )
          .orderBy(asc(weightHistory.measuredAt), asc(weightHistory.id)),
      'Failed to load nutrition context weight history',
    );
  }

  async getFitnessProfile(
    userId: string,
  ): Promise<NutritionContextFitnessProfileRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          id: fitnessProfiles.id,
          revision: fitnessProfiles.revision,
          dateOfBirth: fitnessProfiles.dateOfBirth,
          calculationSex: fitnessProfiles.calculationSex,
          heightCm: fitnessProfiles.heightCm,
          goal: fitnessProfiles.goal,
          activityLevel: fitnessProfiles.activityLevel,
          trainingExperience: fitnessProfiles.trainingExperience,
          trainingDaysPerWeek: fitnessProfiles.trainingDaysPerWeek,
          targetWeightKg: fitnessProfiles.targetWeightKg,
          targetWeeklyWeightChangeKg:
            fitnessProfiles.targetWeeklyWeightChangeKg,
        })
        .from(fitnessProfiles)
        .where(
          and(
            eq(fitnessProfiles.userId, userId),
            isNull(fitnessProfiles.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load nutrition fitness profile');
  }
}
