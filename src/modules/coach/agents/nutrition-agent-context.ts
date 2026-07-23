import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import type { NutritionAgentReadiness } from '../workers/nutrition-agent-readiness.worker.js';
import type { NutritionEnergyMetrics } from '../workers/nutrition-energy.worker.js';
import type { NutritionMathMetrics } from '../workers/nutrition-math.worker.js';
import type { NutritionWeightTrendMetrics } from '../workers/nutrition-weight-trend.worker.js';
import {
  NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION,
  nutritionAgentContextSchema,
  type NutritionAgentContext,
} from './nutrition-agent.contract.js';

export const NUTRITION_AGENT_MAXIMUM_CALORIE_CHANGE = 150;
export const NUTRITION_AGENT_MINIMUM_CADENCE_DAYS = 7;
export const NUTRITION_AGENT_MAXIMUM_CADENCE_DAYS = 21;

export const buildNutritionAgentContext = (input: {
  context: NutritionCoachContext;
  metrics: NutritionMathMetrics;
  readiness: Extract<NutritionAgentReadiness, { status: 'ready' }>;
  energy: NutritionEnergyMetrics;
  weightTrend: NutritionWeightTrendMetrics;
}): NutritionAgentContext => {
  const trackedAverage = input.metrics.averages.perTrackedDay;
  if (!trackedAverage) {
    throw new Error('Nutrition Agent requires a tracked-day average');
  }

  const value = {
    schemaVersion: NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION,
    goal: input.energy.inputs.goal,
    currentTarget: input.context.target
      ? {
          calories: input.context.target.calories,
          protein: input.context.target.protein,
          carbs: input.context.target.carbs,
          fats: input.context.target.fats,
        }
      : null,
    deterministicMetrics: {
      bmrCalories: input.energy.bmrCalories,
      tdeeCalories: input.energy.tdeeCalories,
      goalAdjustedCalories: input.energy.goalAdjustedCalories,
      permissibleCalories: input.energy.permissibleCalories,
      proteinGrams: input.energy.proteinGrams,
      fatGrams: input.energy.fatGrams,
    },
    adherence: {
      lookbackDays: input.context.period.lookbackDays,
      trackedDays: input.readiness.trackedDays,
      coveragePercent: input.metrics.dataCompleteness.coveragePercent,
      averageTrackedCalories: trackedAverage.calories,
      averageTrackedProtein: trackedAverage.protein,
      weightTrendKgPerWeek:
        input.weightTrend.status === 'available'
          ? input.weightTrend.slopeKgPerWeek
          : null,
    },
    policy: {
      maximumCalorieChange: NUTRITION_AGENT_MAXIMUM_CALORIE_CHANGE,
      minimumAdjustmentCadenceDays: NUTRITION_AGENT_MINIMUM_CADENCE_DAYS,
      maximumAdjustmentCadenceDays: NUTRITION_AGENT_MAXIMUM_CADENCE_DAYS,
    },
  };

  return nutritionAgentContextSchema.parse(value);
};
