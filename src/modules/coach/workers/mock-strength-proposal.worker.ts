import type { StrengthCoachContext } from '../context/strength-context-builder.js';

export const MOCK_STRENGTH_PROPOSAL_POLICY_VERSION =
  'mock-strength-proposal-v1';

export type MockStrengthProposalSet = {
  sourceSetId: string;
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  targetRpe: number;
  adjustment: 'decrease' | 'maintain' | 'increase';
  adjustmentPercent: number;
};

export type MockStrengthProposal = {
  policyVersion: typeof MOCK_STRENGTH_PROPOSAL_POLICY_VERSION;
  sourceSessionId: string;
  summary: string;
  sets: MockStrengthProposalSet[];
};

const roundToHalfKilogram = (value: number): number =>
  Math.round(value * 2) / 2;

const resolveAdjustment = (
  actualRpe: number | null,
): {
  adjustment: MockStrengthProposalSet['adjustment'];
  multiplier: number;
  adjustmentPercent: number;
} => {
  if (actualRpe !== null && actualRpe >= 9) {
    return {
      adjustment: 'decrease',
      multiplier: 0.975,
      adjustmentPercent: -2.5,
    };
  }
  if (actualRpe !== null && actualRpe <= 7.5) {
    return {
      adjustment: 'increase',
      multiplier: 1.025,
      adjustmentPercent: 2.5,
    };
  }
  return { adjustment: 'maintain', multiplier: 1, adjustmentPercent: 0 };
};

export const createMockStrengthProposal = (
  context: StrengthCoachContext,
): MockStrengthProposal => {
  const primarySession = context.sessions.find(
    (session) => session.id === context.primarySessionId,
  );
  if (!primarySession) {
    throw new Error(
      'Primary session is required to create a strength proposal',
    );
  }

  const sets = primarySession.sets
    .filter((set) => set.completed)
    .map((set): MockStrengthProposalSet => {
      const adjustment = resolveAdjustment(set.actualRpe);
      return {
        sourceSetId: set.id,
        exerciseId: set.exerciseId,
        exerciseName: set.exerciseName,
        weight: roundToHalfKilogram(set.weight * adjustment.multiplier),
        reps: set.reps,
        targetRpe: 8,
        adjustment: adjustment.adjustment,
        adjustmentPercent: adjustment.adjustmentPercent,
      };
    });

  if (sets.length === 0) {
    throw new Error('Primary session has no completed sets');
  }

  const increaseCount = sets.filter(
    (set) => set.adjustment === 'increase',
  ).length;
  const decreaseCount = sets.filter(
    (set) => set.adjustment === 'decrease',
  ).length;
  const maintainCount = sets.length - increaseCount - decreaseCount;

  return {
    policyVersion: MOCK_STRENGTH_PROPOSAL_POLICY_VERSION,
    sourceSessionId: primarySession.id,
    summary: `${increaseCount} increased, ${maintainCount} maintained, ${decreaseCount} reduced based on recorded RPE.`,
    sets,
  };
};
