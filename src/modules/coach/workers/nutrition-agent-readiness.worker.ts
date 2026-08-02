import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import type { NutritionMathMetrics } from './nutrition-math.worker.js';

export const NUTRITION_AGENT_READINESS_POLICY_VERSION =
  'nutrition-agent-readiness-v1';

export type NutritionAgentReadinessIssue = {
  code: string;
  field: string;
  message: string;
};

export type NutritionAgentReadiness =
  | {
      policyVersion: typeof NUTRITION_AGENT_READINESS_POLICY_VERSION;
      status: 'ready';
      ageYears: number;
      profileRevision: number;
      trackedDays: number;
    }
  | {
      policyVersion: typeof NUTRITION_AGENT_READINESS_POLICY_VERSION;
      status: 'needs_input';
      missingFields: string[];
      messageCode: 'nutrition_agent_profile_incomplete';
    }
  | {
      policyVersion: typeof NUTRITION_AGENT_READINESS_POLICY_VERSION;
      status: 'blocked';
      issues: NutritionAgentReadinessIssue[];
      messageCode: 'nutrition_agent_context_unsupported';
    };

const CALCULATION_SEXES = new Set(['male', 'female']);
const GOALS = new Set(['maintain', 'fat_loss', 'muscle_gain', 'recomposition']);
const ACTIVITY_LEVELS = new Set([
  'sedentary',
  'light',
  'moderate',
  'high',
  'very_high',
]);
const SUPPORTED_WEIGHT_UNITS = new Set(['kg', 'lb', 'lbs']);

const calculateAge = (dateOfBirth: string, asOfDate: string): number | null => {
  const birth = new Date(`${dateOfBirth}T00:00:00.000Z`);
  const asOf = new Date(`${asOfDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(birth.getTime()) ||
    !Number.isFinite(asOf.getTime()) ||
    birth > asOf
  ) {
    return null;
  }

  let age = asOf.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    asOf.getUTCMonth() < birth.getUTCMonth() ||
    (asOf.getUTCMonth() === birth.getUTCMonth() &&
      asOf.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
};

export const evaluateNutritionAgentReadiness = (
  context: NutritionCoachContext,
  metrics: Pick<NutritionMathMetrics, 'dataCompleteness'>,
): NutritionAgentReadiness => {
  const missingFields: string[] = [];
  const profile = context.fitnessProfile;

  if (!profile) {
    missingFields.push('fitnessProfile');
  } else {
    if (!profile.dateOfBirth) missingFields.push('fitnessProfile.dateOfBirth');
    if (!profile.calculationSex)
      missingFields.push('fitnessProfile.calculationSex');
    if (profile.heightCm === null)
      missingFields.push('fitnessProfile.heightCm');
    if (!profile.goal) missingFields.push('fitnessProfile.goal');
    if (!profile.activityLevel)
      missingFields.push('fitnessProfile.activityLevel');
    if (
      (profile.goal === 'fat_loss' || profile.goal === 'muscle_gain') &&
      profile.targetWeeklyWeightChangeKg === null
    ) {
      missingFields.push('fitnessProfile.targetWeeklyWeightChangeKg');
    }
  }

  if (!context.latestWeight) {
    missingFields.push('latestWeight');
  }
  if (metrics.dataCompleteness.trackedDays < 3) {
    missingFields.push('nutritionHistory.minimumTrackedDays');
  }

  if (missingFields.length > 0) {
    return {
      policyVersion: NUTRITION_AGENT_READINESS_POLICY_VERSION,
      status: 'needs_input',
      missingFields,
      messageCode: 'nutrition_agent_profile_incomplete',
    };
  }

  const issues: NutritionAgentReadinessIssue[] = [];
  const completeProfile = profile!;
  const latestWeight = context.latestWeight!;
  const ageYears = calculateAge(
    completeProfile.dateOfBirth!,
    context.period.endDate,
  );

  if (ageYears === null || ageYears < 18 || ageYears > 100) {
    issues.push({
      code: 'NUTRITION_AGENT_AGE_UNSUPPORTED',
      field: 'fitnessProfile.dateOfBirth',
      message: 'Nutrition Agent supports adults from 18 through 100 years old.',
    });
  }
  if (!CALCULATION_SEXES.has(completeProfile.calculationSex!)) {
    issues.push({
      code: 'NUTRITION_AGENT_CALCULATION_SEX_INVALID',
      field: 'fitnessProfile.calculationSex',
      message:
        'Calculation sex is not supported by the configured BMR formula.',
    });
  }
  if (
    completeProfile.heightCm === null ||
    completeProfile.heightCm < 50 ||
    completeProfile.heightCm > 300
  ) {
    issues.push({
      code: 'NUTRITION_AGENT_HEIGHT_INVALID',
      field: 'fitnessProfile.heightCm',
      message: 'Height is outside the supported calculation range.',
    });
  }
  if (!GOALS.has(completeProfile.goal!)) {
    issues.push({
      code: 'NUTRITION_AGENT_GOAL_INVALID',
      field: 'fitnessProfile.goal',
      message: 'Fitness goal is not supported.',
    });
  }
  if (!ACTIVITY_LEVELS.has(completeProfile.activityLevel!)) {
    issues.push({
      code: 'NUTRITION_AGENT_ACTIVITY_INVALID',
      field: 'fitnessProfile.activityLevel',
      message: 'Activity level is not supported.',
    });
  }
  if (!SUPPORTED_WEIGHT_UNITS.has(latestWeight.unit.toLowerCase())) {
    issues.push({
      code: 'NUTRITION_AGENT_WEIGHT_UNIT_UNSUPPORTED',
      field: 'latestWeight.unit',
      message: 'Latest weight must use kilograms or pounds.',
    });
  }
  if (!Number.isFinite(latestWeight.value) || latestWeight.value <= 0) {
    issues.push({
      code: 'NUTRITION_AGENT_WEIGHT_INVALID',
      field: 'latestWeight.value',
      message: 'Latest weight must be a positive finite number.',
    });
  }

  if (issues.length > 0 || ageYears === null) {
    return {
      policyVersion: NUTRITION_AGENT_READINESS_POLICY_VERSION,
      status: 'blocked',
      issues,
      messageCode: 'nutrition_agent_context_unsupported',
    };
  }

  return {
    policyVersion: NUTRITION_AGENT_READINESS_POLICY_VERSION,
    status: 'ready',
    ageYears,
    profileRevision: completeProfile.revision,
    trackedDays: metrics.dataCompleteness.trackedDays,
  };
};
