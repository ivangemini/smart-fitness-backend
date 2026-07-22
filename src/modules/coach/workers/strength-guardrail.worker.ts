import { calculateVolumeChangePercent } from './strength-metrics.worker.js';

export const STRENGTH_GUARDRAIL_POLICY_VERSION = 'strength-guardrail-v1';

export type StrengthGuardrailSeverity = 'hard_block' | 'modify' | 'warning';

export type StrengthGuardrailIssue = {
  code: string;
  severity: StrengthGuardrailSeverity;
  path: string;
  message: string;
  actual?: number | string;
  limit?: number | string;
};

export type ProposedStrengthSet = {
  exerciseId: string;
  weight: number;
  reps: number;
  targetRpe?: number | null;
};

export type StrengthGuardrailPolicy = {
  maxVolumeIncreasePercent: number;
  maxSetsPerExercise: number;
  minTargetRpe: number;
  maxTargetRpe: number;
  forbiddenExerciseIds: readonly string[];
};

export type StrengthGuardrailResult = {
  policyVersion: typeof STRENGTH_GUARDRAIL_POLICY_VERSION;
  status: 'valid' | 'modify' | 'blocked';
  proposedTonnage: number;
  volumeChangePercent: number | null;
  issues: StrengthGuardrailIssue[];
};

export const DEFAULT_STRENGTH_GUARDRAIL_POLICY: StrengthGuardrailPolicy = {
  maxVolumeIncreasePercent: 15,
  maxSetsPerExercise: 10,
  minTargetRpe: 6,
  maxTargetRpe: 10,
  forbiddenExerciseIds: [],
};

const assertPolicy = (policy: StrengthGuardrailPolicy): void => {
  if (!Number.isFinite(policy.maxVolumeIncreasePercent) || policy.maxVolumeIncreasePercent < 0) {
    throw new Error('maxVolumeIncreasePercent must be nonnegative');
  }
  if (!Number.isInteger(policy.maxSetsPerExercise) || policy.maxSetsPerExercise < 1) {
    throw new Error('maxSetsPerExercise must be a positive integer');
  }
  if (
    !Number.isFinite(policy.minTargetRpe) ||
    !Number.isFinite(policy.maxTargetRpe) ||
    policy.minTargetRpe > policy.maxTargetRpe
  ) {
    throw new Error('target RPE range is invalid');
  }
};

export const validateStrengthProposal = (
  previousTonnage: number,
  proposedSets: readonly ProposedStrengthSet[],
  policy: StrengthGuardrailPolicy = DEFAULT_STRENGTH_GUARDRAIL_POLICY,
): StrengthGuardrailResult => {
  assertPolicy(policy);
  if (!Number.isFinite(previousTonnage) || previousTonnage < 0) {
    throw new Error('previousTonnage must be nonnegative');
  }

  const issues: StrengthGuardrailIssue[] = [];
  const setCountByExercise = new Map<string, number>();
  const forbidden = new Set(policy.forbiddenExerciseIds);
  let proposedTonnage = 0;

  proposedSets.forEach((set, index) => {
    if (!set.exerciseId.trim()) {
      throw new Error(`proposedSets[${index}].exerciseId is required`);
    }
    if (!Number.isFinite(set.weight) || set.weight < 0) {
      throw new Error(`proposedSets[${index}].weight must be nonnegative`);
    }
    if (!Number.isInteger(set.reps) || set.reps < 0) {
      throw new Error(`proposedSets[${index}].reps must be a nonnegative integer`);
    }

    proposedTonnage += set.weight * set.reps;
    setCountByExercise.set(
      set.exerciseId,
      (setCountByExercise.get(set.exerciseId) ?? 0) + 1,
    );

    if (forbidden.has(set.exerciseId)) {
      issues.push({
        code: 'FORBIDDEN_EXERCISE',
        severity: 'hard_block',
        path: `sets.${index}.exerciseId`,
        message: 'The proposed exercise is forbidden by the active limitation policy.',
        actual: set.exerciseId,
      });
    }

    if (
      set.targetRpe !== undefined &&
      set.targetRpe !== null &&
      (set.targetRpe < policy.minTargetRpe || set.targetRpe > policy.maxTargetRpe)
    ) {
      issues.push({
        code: 'TARGET_RPE_OUT_OF_RANGE',
        severity: 'modify',
        path: `sets.${index}.targetRpe`,
        message: 'Target RPE is outside the configured range.',
        actual: set.targetRpe,
        limit: `${policy.minTargetRpe}-${policy.maxTargetRpe}`,
      });
    }
  });

  for (const [exerciseId, setCount] of setCountByExercise) {
    if (setCount > policy.maxSetsPerExercise) {
      issues.push({
        code: 'EXERCISE_SET_LIMIT_EXCEEDED',
        severity: 'modify',
        path: `exercises.${exerciseId}.sets`,
        message: 'The proposed exercise set count exceeds the configured limit.',
        actual: setCount,
        limit: policy.maxSetsPerExercise,
      });
    }
  }

  const roundedTonnage = Math.round((proposedTonnage + Number.EPSILON) * 100) / 100;
  const volumeChangePercent = calculateVolumeChangePercent(previousTonnage, roundedTonnage);
  if (
    volumeChangePercent !== null &&
    volumeChangePercent > policy.maxVolumeIncreasePercent
  ) {
    issues.push({
      code: 'VOLUME_INCREASE_LIMIT_EXCEEDED',
      severity: 'modify',
      path: 'totalTonnage',
      message: 'The proposed tonnage increase exceeds the configured limit.',
      actual: volumeChangePercent,
      limit: policy.maxVolumeIncreasePercent,
    });
  }

  const status = issues.some((issue) => issue.severity === 'hard_block')
    ? 'blocked'
    : issues.length > 0
      ? 'modify'
      : 'valid';

  return {
    policyVersion: STRENGTH_GUARDRAIL_POLICY_VERSION,
    status,
    proposedTonnage: roundedTonnage,
    volumeChangePercent,
    issues,
  };
};
