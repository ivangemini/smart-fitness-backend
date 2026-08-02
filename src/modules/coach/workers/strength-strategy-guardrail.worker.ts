import type {
  StrengthAgentContext,
  StrengthAgentOutput,
} from '../agents/strength-agent.contract.js';
import type { StructuredModelValidationIssue } from '../agents/structured-model-client.js';
import {
  validateStrengthProposal,
  type StrengthGuardrailIssue,
} from './strength-guardrail.worker.js';

export const STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION =
  'strength-strategy-guardrail-v1';

export type StrengthStrategyGuardrailResult = {
  policyVersion: typeof STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION;
  status: 'valid' | 'modify' | 'blocked';
  proposedTonnage: number;
  volumeChangePercent: number | null;
  issues: StrengthGuardrailIssue[];
  requiresConfirmation: true;
  approvedForAutomaticApply: false;
};

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const percentChange = (source: number, proposed: number): number | null => {
  if (source === 0) return proposed === 0 ? 0 : null;
  return round(((proposed - source) / source) * 100);
};

const adjustmentFor = (
  sourceWeight: number,
  sourceReps: number,
  proposedWeight: number,
  proposedReps: number,
): StrengthAgentOutput['sets'][number]['adjustment'] => {
  const sourceWork = sourceWeight * sourceReps;
  const proposedWork = proposedWeight * proposedReps;
  if (proposedWork > sourceWork) return 'increase';
  if (proposedWork < sourceWork) return 'decrease';
  return 'maintain';
};

export const validateStrengthStrategyProposal = (
  context: StrengthAgentContext,
  output: StrengthAgentOutput,
): StrengthStrategyGuardrailResult => {
  const issues: StrengthGuardrailIssue[] = [];
  const sourceSets = new Map(
    context.sourceSession.sets.map((set) => [set.id, set]),
  );
  const usedSourceSetIds = new Set<string>();
  const allowedExerciseIds = new Set(context.policy.allowedExerciseIds);

  if (output.sourceSessionId !== context.sourceSession.id) {
    issues.push({
      code: 'SOURCE_SESSION_MISMATCH',
      severity: 'hard_block',
      path: 'sourceSessionId',
      message: 'The proposal must reference the immutable source session.',
      actual: output.sourceSessionId,
      limit: context.sourceSession.id,
    });
  }

  output.sets.forEach((set, index) => {
    const sourceSet = sourceSets.get(set.sourceSetId);
    if (!sourceSet) {
      issues.push({
        code: 'SOURCE_SET_UNKNOWN',
        severity: 'hard_block',
        path: `sets.${index}.sourceSetId`,
        message: 'Every proposed set must reference a completed source set.',
        actual: set.sourceSetId,
      });
      return;
    }

    if (usedSourceSetIds.has(set.sourceSetId)) {
      issues.push({
        code: 'SOURCE_SET_DUPLICATED',
        severity: 'hard_block',
        path: `sets.${index}.sourceSetId`,
        message: 'A source set may be proposed exactly once.',
        actual: set.sourceSetId,
      });
    }
    usedSourceSetIds.add(set.sourceSetId);

    if (!allowedExerciseIds.has(set.exerciseId)) {
      issues.push({
        code: 'EXERCISE_OUTSIDE_SOURCE_SESSION',
        severity: 'hard_block',
        path: `sets.${index}.exerciseId`,
        message:
          'The first Strength Agent version may only reuse source-session exercises.',
        actual: set.exerciseId,
      });
    }

    if (set.exerciseId !== sourceSet.exerciseId) {
      issues.push({
        code: 'SOURCE_EXERCISE_MISMATCH',
        severity: 'hard_block',
        path: `sets.${index}.exerciseId`,
        message: 'A proposed set cannot change the exercise of its source set.',
        actual: set.exerciseId,
        limit: sourceSet.exerciseId,
      });
    }

    if (set.exerciseName !== sourceSet.exerciseName) {
      issues.push({
        code: 'SOURCE_EXERCISE_NAME_MISMATCH',
        severity: 'modify',
        path: `sets.${index}.exerciseName`,
        message: 'Exercise names must remain identical to the source snapshot.',
        actual: set.exerciseName,
        limit: sourceSet.exerciseName,
      });
    }

    const weightChange = percentChange(sourceSet.weight, set.weight);
    if (weightChange === null) {
      issues.push({
        code: 'WEIGHT_BASELINE_UNAVAILABLE',
        severity: set.weight === 0 ? 'warning' : 'modify',
        path: `sets.${index}.weight`,
        message:
          'A positive proposed weight requires a positive source-set baseline.',
        actual: set.weight,
        limit: sourceSet.weight,
      });
    } else if (weightChange > context.policy.maximumWeightIncreasePercent) {
      issues.push({
        code: 'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED',
        severity: 'modify',
        path: `sets.${index}.weight`,
        message: 'Per-set weight increase exceeds the configured limit.',
        actual: weightChange,
        limit: context.policy.maximumWeightIncreasePercent,
      });
    } else if (weightChange < -context.policy.maximumWeightDecreasePercent) {
      issues.push({
        code: 'SET_WEIGHT_DECREASE_LIMIT_EXCEEDED',
        severity: 'modify',
        path: `sets.${index}.weight`,
        message: 'Per-set weight decrease exceeds the configured limit.',
        actual: weightChange,
        limit: -context.policy.maximumWeightDecreasePercent,
      });
    }

    const repsDelta = Math.abs(set.reps - sourceSet.reps);
    if (repsDelta > context.policy.maximumRepsDelta) {
      issues.push({
        code: 'SET_REPS_DELTA_LIMIT_EXCEEDED',
        severity: 'modify',
        path: `sets.${index}.reps`,
        message: 'Per-set repetition change exceeds the configured limit.',
        actual: repsDelta,
        limit: context.policy.maximumRepsDelta,
      });
    }

    const expectedAdjustment = adjustmentFor(
      sourceSet.weight,
      sourceSet.reps,
      set.weight,
      set.reps,
    );
    if (set.adjustment !== expectedAdjustment) {
      issues.push({
        code: 'SET_ADJUSTMENT_LABEL_MISMATCH',
        severity: 'modify',
        path: `sets.${index}.adjustment`,
        message: 'The adjustment label must match the proposed set workload.',
        actual: set.adjustment,
        limit: expectedAdjustment,
      });
    }
  });

  for (const sourceSet of context.sourceSession.sets) {
    if (!usedSourceSetIds.has(sourceSet.id)) {
      issues.push({
        code: 'SOURCE_SET_MISSING',
        severity: 'modify',
        path: `sourceSets.${sourceSet.id}`,
        message: 'Every completed source set must be represented exactly once.',
        actual: sourceSet.id,
      });
    }
  }

  const baseGuardrail = validateStrengthProposal(
    context.deterministicMetrics.previousTonnage,
    output.sets.map((set) => ({
      exerciseId: set.exerciseId,
      weight: set.weight,
      reps: set.reps,
      targetRpe: set.targetRpe,
    })),
    {
      maxVolumeIncreasePercent: context.policy.maximumVolumeIncreasePercent,
      maxSetsPerExercise: 10,
      minTargetRpe: context.policy.minimumTargetRpe,
      maxTargetRpe: context.policy.maximumTargetRpe,
      forbiddenExerciseIds: [],
    },
  );
  issues.push(...baseGuardrail.issues);

  const status = issues.some((issue) => issue.severity === 'hard_block')
    ? 'blocked'
    : issues.some((issue) => issue.severity === 'modify')
      ? 'modify'
      : 'valid';

  return {
    policyVersion: STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION,
    status,
    proposedTonnage: baseGuardrail.proposedTonnage,
    volumeChangePercent: baseGuardrail.volumeChangePercent,
    issues,
    requiresConfirmation: true,
    approvedForAutomaticApply: false,
  };
};

export const toStrengthStrategyValidationIssues = (
  result: StrengthStrategyGuardrailResult,
): StructuredModelValidationIssue[] =>
  result.issues
    .filter((issue) => issue.severity !== 'warning')
    .map((issue) => ({
      path: issue.path,
      code: issue.code,
      message: issue.message,
    }));
