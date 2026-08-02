import type { StrengthCoachContext } from '../context/strength-context-builder.js';
import {
  DEFAULT_STRENGTH_GUARDRAIL_POLICY,
} from '../workers/strength-guardrail.worker.js';
import type { StrengthMetrics } from '../workers/strength-metrics.worker.js';
import {
  STRENGTH_AGENT_CONTEXT_SCHEMA_VERSION,
  strengthAgentContextSchema,
  type StrengthAgentContext,
} from './strength-agent.contract.js';

export const STRENGTH_AGENT_MAXIMUM_WEIGHT_INCREASE_PERCENT = 5;
export const STRENGTH_AGENT_MAXIMUM_WEIGHT_DECREASE_PERCENT = 10;
export const STRENGTH_AGENT_MAXIMUM_REPS_DELTA = 2;

export const buildStrengthAgentContext = (input: {
  context: StrengthCoachContext;
  primaryMetrics: StrengthMetrics;
}): StrengthAgentContext => {
  const primarySession = input.context.sessions.find(
    (session) => session.id === input.context.primarySessionId,
  );
  if (!primarySession) {
    throw new Error('Strength Agent requires a primary completed session');
  }

  const completedSets = primarySession.sets.filter((set) => set.completed);
  if (completedSets.length === 0) {
    throw new Error('Strength Agent requires completed source sets');
  }

  const allowedExerciseIds = [
    ...new Set(completedSets.map((set) => set.exerciseId)),
  ].sort((left, right) => left.localeCompare(right));

  return strengthAgentContextSchema.parse({
    schemaVersion: STRENGTH_AGENT_CONTEXT_SCHEMA_VERSION,
    sourceSession: {
      id: primarySession.id,
      revision: primarySession.revision,
      workoutTitle: primarySession.workoutTitle,
      finishedAt: primarySession.finishedAt,
      durationMinutes: primarySession.durationMinutes,
      sets: completedSets.map((set) => ({
        id: set.id,
        exerciseId: set.exerciseId,
        exerciseName: set.exerciseName,
        weight: set.weight,
        reps: set.reps,
        actualRpe: set.actualRpe,
      })),
    },
    deterministicMetrics: {
      previousTonnage: input.primaryMetrics.totalTonnage,
      completedSets: input.primaryMetrics.completedSets,
      totalReps: input.primaryMetrics.totalReps,
      averageActualRpe: input.primaryMetrics.averageActualRpe,
      byExercise: input.primaryMetrics.byExercise,
    },
    policy: {
      allowedExerciseIds,
      maximumVolumeIncreasePercent:
        DEFAULT_STRENGTH_GUARDRAIL_POLICY.maxVolumeIncreasePercent,
      maximumWeightIncreasePercent:
        STRENGTH_AGENT_MAXIMUM_WEIGHT_INCREASE_PERCENT,
      maximumWeightDecreasePercent:
        STRENGTH_AGENT_MAXIMUM_WEIGHT_DECREASE_PERCENT,
      maximumRepsDelta: STRENGTH_AGENT_MAXIMUM_REPS_DELTA,
      minimumTargetRpe: DEFAULT_STRENGTH_GUARDRAIL_POLICY.minTargetRpe,
      maximumTargetRpe: DEFAULT_STRENGTH_GUARDRAIL_POLICY.maxTargetRpe,
    },
  });
};
