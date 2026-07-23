import type { CoachRunWithAgents } from '../../../repositories/index.js';

export const COMBINED_COACH_REVIEW_POLICY_VERSION = 'combined-coach-review-v1';

export type CombinedCoachStatus = 'ready' | 'modify' | 'needs_input' | 'blocked';
export type CombinedCoachIssueSeverity =
  | 'input_required'
  | 'warning'
  | 'modify'
  | 'hard_block';

export type CombinedCoachIssue = {
  code: string;
  severity: CombinedCoachIssueSeverity;
  domain: 'strength' | 'nutrition' | 'safety_recovery';
  message: string;
};

export type CombinedStrengthSummary = {
  runId: string;
  status: 'ready' | 'needs_input';
  completedSets: number | null;
  totalReps: number | null;
  totalTonnage: number | null;
  averageActualRpe: number | null;
  primarySessionId: string | null;
};

export type CombinedNutritionSummary = {
  runId: string;
  status: 'ready' | 'needs_input' | 'blocked';
  trackedDays: number | null;
  coveragePercent: number | null;
  averageCaloriesPerTrackedDay: number | null;
  averageProteinPerTrackedDay: number | null;
  targetAvailable: boolean | null;
  agentReadiness: 'ready' | 'needs_input' | 'blocked' | null;
};

export type CombinedSafetySummary = {
  runId: string;
  status: CombinedCoachStatus;
  recommendedLoadMultiplier: number;
  restrictionCount: number;
  issueCount: number;
};

export type CombinedCoachReview = {
  policyVersion: typeof COMBINED_COACH_REVIEW_POLICY_VERSION;
  status: CombinedCoachStatus;
  strength: CombinedStrengthSummary;
  nutrition: CombinedNutritionSummary;
  safety: CombinedSafetySummary;
  issues: CombinedCoachIssue[];
  automaticApplication: false;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readFiniteNonnegative = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid combined review field: ${field}`);
  }
  return value;
};

const readNullableFinite = (
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number | null => {
  if (value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(`Invalid combined review field: ${field}`);
  }
  return value;
};

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid combined review field: ${field}`);
  }
  return value;
};

const assertChild = (
  child: CoachRunWithAgents,
  domain: 'strength' | 'nutrition' | 'safety_recovery',
  requestType: string,
): Record<string, unknown> => {
  if (child.run.domain !== domain || child.run.requestType !== requestType) {
    throw new Error(`Invalid combined review child: ${domain}`);
  }
  if (child.run.status !== 'completed' && child.run.status !== 'rejected') {
    throw new Error(`Combined review child is not terminal: ${domain}`);
  }
  if (!isRecord(child.run.result)) {
    throw new Error(`Combined review child has no result: ${domain}`);
  }
  return child.run.result;
};

const summarizeStrength = (child: CoachRunWithAgents): CombinedStrengthSummary => {
  const result = assertChild(child, 'strength', 'session_review');
  if (child.run.status === 'rejected') {
    if (result.kind !== 'strength-run-rejected') {
      throw new Error('Invalid rejected strength result');
    }
    return {
      runId: child.run.id,
      status: 'needs_input',
      completedSets: null,
      totalReps: null,
      totalTonnage: null,
      averageActualRpe: null,
      primarySessionId: null,
    };
  }
  if (result.kind !== 'strength-session-review' || !isRecord(result.metrics)) {
    throw new Error('Invalid completed strength result');
  }
  const metrics = result.metrics;
  const completedSets = readFiniteNonnegative(metrics.completedSets, 'strength.completedSets');
  const totalReps = readFiniteNonnegative(metrics.totalReps, 'strength.totalReps');
  if (!Number.isInteger(completedSets) || !Number.isInteger(totalReps)) {
    throw new Error('Invalid combined review integer strength metrics');
  }
  return {
    runId: child.run.id,
    status: 'ready',
    completedSets,
    totalReps,
    totalTonnage: readFiniteNonnegative(metrics.totalTonnage, 'strength.totalTonnage'),
    averageActualRpe: readNullableFinite(
      metrics.averageActualRpe,
      'strength.averageActualRpe',
      6,
      10,
    ),
    primarySessionId: readString(result.primarySessionId, 'strength.primarySessionId'),
  };
};

const summarizeNutrition = (child: CoachRunWithAgents): CombinedNutritionSummary => {
  const result = assertChild(child, 'nutrition', 'nutrition_review');
  if (child.run.status === 'rejected') {
    if (result.kind !== 'nutrition-run-rejected') {
      throw new Error('Invalid rejected nutrition result');
    }
    return {
      runId: child.run.id,
      status: 'needs_input',
      trackedDays: null,
      coveragePercent: null,
      averageCaloriesPerTrackedDay: null,
      averageProteinPerTrackedDay: null,
      targetAvailable: null,
      agentReadiness: null,
    };
  }
  if (
    result.kind !== 'nutrition-review' ||
    !isRecord(result.metrics) ||
    !isRecord(result.metrics.dataCompleteness) ||
    !isRecord(result.metrics.averages) ||
    !isRecord(result.agentReadiness) ||
    typeof result.targetAvailable !== 'boolean'
  ) {
    throw new Error('Invalid completed nutrition result');
  }
  const completeness = result.metrics.dataCompleteness;
  const trackedDays = readFiniteNonnegative(completeness.trackedDays, 'nutrition.trackedDays');
  const coveragePercent = readFiniteNonnegative(
    completeness.coveragePercent,
    'nutrition.coveragePercent',
  );
  if (!Number.isInteger(trackedDays) || coveragePercent > 100) {
    throw new Error('Invalid combined review nutrition completeness');
  }
  const readinessStatus = result.agentReadiness.status;
  if (
    readinessStatus !== 'ready' &&
    readinessStatus !== 'needs_input' &&
    readinessStatus !== 'blocked'
  ) {
    throw new Error('Invalid combined review nutrition readiness');
  }
  const perTrackedDay = result.metrics.averages.perTrackedDay;
  if (perTrackedDay !== null && !isRecord(perTrackedDay)) {
    throw new Error('Invalid combined review tracked-day averages');
  }
  return {
    runId: child.run.id,
    status: readinessStatus,
    trackedDays,
    coveragePercent,
    averageCaloriesPerTrackedDay:
      perTrackedDay === null
        ? null
        : readFiniteNonnegative(perTrackedDay.calories, 'nutrition.averageCalories'),
    averageProteinPerTrackedDay:
      perTrackedDay === null
        ? null
        : readFiniteNonnegative(perTrackedDay.protein, 'nutrition.averageProtein'),
    targetAvailable: result.targetAvailable,
    agentReadiness: readinessStatus,
  };
};

const summarizeSafety = (child: CoachRunWithAgents): CombinedSafetySummary => {
  const result = assertChild(child, 'safety_recovery', 'safety_recovery_review');
  const expectedKind =
    child.run.status === 'rejected'
      ? 'safety-recovery-run-rejected'
      : 'safety-recovery-review';
  if (result.kind !== expectedKind || !isRecord(result.readiness)) {
    throw new Error('Invalid safety recovery result');
  }
  const readiness = result.readiness;
  const status = readiness.status;
  if (
    status !== 'ready' &&
    status !== 'modify' &&
    status !== 'needs_input' &&
    status !== 'blocked'
  ) {
    throw new Error('Invalid safety recovery status');
  }
  if (!Array.isArray(readiness.restrictions) || !Array.isArray(readiness.issues)) {
    throw new Error('Invalid safety recovery collections');
  }
  const multiplier = readFiniteNonnegative(
    readiness.recommendedLoadMultiplier,
    'safety.recommendedLoadMultiplier',
  );
  if (multiplier > 1) {
    throw new Error('Invalid safety recovery load multiplier');
  }
  return {
    runId: child.run.id,
    status,
    recommendedLoadMultiplier: multiplier,
    restrictionCount: readiness.restrictions.length,
    issueCount: readiness.issues.length,
  };
};

const finalStatus = (
  strength: CombinedStrengthSummary,
  nutrition: CombinedNutritionSummary,
  safety: CombinedSafetySummary,
): CombinedCoachStatus => {
  if (safety.status === 'blocked' || nutrition.status === 'blocked') return 'blocked';
  if (
    safety.status === 'needs_input' ||
    strength.status === 'needs_input' ||
    nutrition.status === 'needs_input'
  ) {
    return 'needs_input';
  }
  if (safety.status === 'modify') return 'modify';
  return 'ready';
};

export const evaluateCombinedCoachReview = (input: {
  strength: CoachRunWithAgents;
  nutrition: CoachRunWithAgents;
  safety: CoachRunWithAgents;
}): CombinedCoachReview => {
  const strength = summarizeStrength(input.strength);
  const nutrition = summarizeNutrition(input.nutrition);
  const safety = summarizeSafety(input.safety);
  const issues: CombinedCoachIssue[] = [];

  if (strength.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_STRENGTH_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'strength',
      message: 'A completed workout with sufficient normalized sets is required.',
    });
  }
  if (nutrition.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_NUTRITION_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'nutrition',
      message: 'Nutrition history and profile inputs are not ready for a combined review.',
    });
  } else if (nutrition.status === 'blocked') {
    issues.push({
      code: 'COMBINED_NUTRITION_BLOCKED',
      severity: 'hard_block',
      domain: 'nutrition',
      message: 'The nutrition context is unsupported for a combined Coach review.',
    });
  }
  if (
    nutrition.status === 'ready' &&
    nutrition.coveragePercent !== null &&
    nutrition.coveragePercent < 100
  ) {
    issues.push({
      code: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
      severity: 'warning',
      domain: 'nutrition',
      message: 'Nutrition history is usable but does not cover every calendar day.',
    });
  }
  if (safety.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_RECOVERY_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'safety_recovery',
      message: 'A recent recovery check-in with sufficient signals is required.',
    });
  } else if (safety.status === 'blocked') {
    issues.push({
      code: 'COMBINED_TRAINING_BLOCKED',
      severity: 'hard_block',
      domain: 'safety_recovery',
      message: 'An explicit self-reported limitation currently pauses training.',
    });
  } else if (safety.status === 'modify') {
    issues.push({
      code: 'COMBINED_TRAINING_MODIFICATION_REQUIRED',
      severity: 'modify',
      domain: 'safety_recovery',
      message: 'The deterministic recovery policy requires load or movement modification.',
    });
  }

  return {
    policyVersion: COMBINED_COACH_REVIEW_POLICY_VERSION,
    status: finalStatus(strength, nutrition, safety),
    strength,
    nutrition,
    safety,
    issues,
    automaticApplication: false,
  };
};
