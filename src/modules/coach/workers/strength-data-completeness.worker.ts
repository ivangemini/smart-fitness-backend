import type { StrengthCoachContext } from '../context/strength-context-builder.js';

export const STRENGTH_DATA_COMPLETENESS_POLICY_VERSION = 'strength-data-completeness-v1';

export type StrengthDataCompletenessSeverity = 'blocking' | 'warning';

export type StrengthDataCompletenessIssue = {
  code: string;
  severity: StrengthDataCompletenessSeverity;
  message: string;
  actual: number | string | null;
  required?: number | string;
};

export type StrengthDataCompletenessPolicy = {
  minimumCompletedSessions: number;
  minimumCompletedSets: number;
  minimumDistinctExercises: number;
  requirePrimarySession: boolean;
};

export type StrengthDataCompletenessResult = {
  policyVersion: typeof STRENGTH_DATA_COMPLETENESS_POLICY_VERSION;
  status: 'sufficient' | 'insufficient';
  issues: StrengthDataCompletenessIssue[];
  summary: {
    completedSessions: number;
    completedSets: number;
    distinctExercises: number;
    hasPrimarySession: boolean;
    hasBodyWeight: boolean;
  };
};

export const DEFAULT_STRENGTH_DATA_COMPLETENESS_POLICY: StrengthDataCompletenessPolicy = {
  minimumCompletedSessions: 1,
  minimumCompletedSets: 3,
  minimumDistinctExercises: 1,
  requirePrimarySession: true,
};

const assertPolicy = (policy: StrengthDataCompletenessPolicy): void => {
  if (!Number.isInteger(policy.minimumCompletedSessions) || policy.minimumCompletedSessions < 0) {
    throw new Error('minimumCompletedSessions must be a nonnegative integer');
  }
  if (!Number.isInteger(policy.minimumCompletedSets) || policy.minimumCompletedSets < 0) {
    throw new Error('minimumCompletedSets must be a nonnegative integer');
  }
  if (!Number.isInteger(policy.minimumDistinctExercises) || policy.minimumDistinctExercises < 0) {
    throw new Error('minimumDistinctExercises must be a nonnegative integer');
  }
};

export const evaluateStrengthDataCompleteness = (
  context: StrengthCoachContext,
  policy: StrengthDataCompletenessPolicy = DEFAULT_STRENGTH_DATA_COMPLETENESS_POLICY,
): StrengthDataCompletenessResult => {
  assertPolicy(policy);

  const issues: StrengthDataCompletenessIssue[] = [];
  const summary = {
    completedSessions: context.history.sessionCount,
    completedSets: context.history.completedSetCount,
    distinctExercises: context.history.distinctExerciseCount,
    hasPrimarySession: Boolean(context.primarySessionId),
    hasBodyWeight: Boolean(context.latestWeight),
  };

  if (summary.completedSessions < policy.minimumCompletedSessions) {
    issues.push({
      code: 'INSUFFICIENT_COMPLETED_SESSIONS',
      severity: 'blocking',
      message: 'Not enough completed workout sessions are available for strength analysis.',
      actual: summary.completedSessions,
      required: policy.minimumCompletedSessions,
    });
  }
  if (summary.completedSets < policy.minimumCompletedSets) {
    issues.push({
      code: 'INSUFFICIENT_COMPLETED_SETS',
      severity: 'blocking',
      message: 'Not enough completed sets are available for strength analysis.',
      actual: summary.completedSets,
      required: policy.minimumCompletedSets,
    });
  }
  if (summary.distinctExercises < policy.minimumDistinctExercises) {
    issues.push({
      code: 'INSUFFICIENT_EXERCISE_COVERAGE',
      severity: 'blocking',
      message: 'Not enough distinct exercises are available for strength analysis.',
      actual: summary.distinctExercises,
      required: policy.minimumDistinctExercises,
    });
  }
  if (policy.requirePrimarySession && !summary.hasPrimarySession) {
    issues.push({
      code: 'PRIMARY_SESSION_UNAVAILABLE',
      severity: 'blocking',
      message: 'A primary completed workout session is required.',
      actual: null,
      required: 'completed workout session',
    });
  }
  if (!summary.hasBodyWeight) {
    issues.push({
      code: 'BODY_WEIGHT_UNAVAILABLE',
      severity: 'warning',
      message: 'Body weight is unavailable; relative strength metrics will be omitted.',
      actual: null,
    });
  }

  return {
    policyVersion: STRENGTH_DATA_COMPLETENESS_POLICY_VERSION,
    status: issues.some((issue) => issue.severity === 'blocking') ? 'insufficient' : 'sufficient',
    issues,
    summary,
  };
};
