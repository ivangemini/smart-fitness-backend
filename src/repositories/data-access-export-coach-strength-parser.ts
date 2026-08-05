import { strengthAgentOutputSchema } from '../modules/coach/agents/strength-agent.contract.js';
import type { CoachExportStrengthProposal } from '../privacy/data-access-export-coach-contract.js';
import {
  invalidCoachExportResult,
  parseStrengthMetrics,
  readArray,
  readBoolean,
  readEnum,
  readInteger,
  readNullableNumber,
  readNullableString,
  readNumber,
  readRecord,
  readString,
} from './data-access-export-coach-parser-common.js';
import type { CoachExportOutcomePatch } from './data-access-export-coach-parser-types.js';

const parseGuardrail = (
  value: unknown,
  field: string,
): Pick<
  CoachExportStrengthProposal,
  'guardrailStatus' | 'proposedTonnage' | 'volumeChangePercent'
> => {
  const guardrail = readRecord(value, field);
  return {
    guardrailStatus: readEnum(guardrail.status, `${field}.status`, [
      'valid',
      'modify',
      'blocked',
    ] as const),
    proposedTonnage: readNumber(
      guardrail.proposedTonnage,
      `${field}.proposedTonnage`,
      0,
      1_000_000_000,
    ),
    volumeChangePercent: readNullableNumber(
      guardrail.volumeChangePercent,
      `${field}.volumeChangePercent`,
      -100,
      10_000,
    ),
  };
};

const parseMockProposal = (
  value: unknown,
  guardrailValue: unknown,
): CoachExportStrengthProposal => {
  const proposal = readRecord(value, 'result.proposal');
  const guardrail = parseGuardrail(guardrailValue, 'result.guardrail');
  const sets = readArray(proposal.sets, 'result.proposal.sets', 100).map(
    (item, index) => {
      const set = readRecord(item, `result.proposal.sets.${index}`);
      return {
        exerciseName: readString(
          set.exerciseName,
          `result.proposal.sets.${index}.exerciseName`,
          200,
        ),
        weight: readNumber(
          set.weight,
          `result.proposal.sets.${index}.weight`,
          0,
          2_000,
        ),
        reps: readInteger(
          set.reps,
          `result.proposal.sets.${index}.reps`,
          0,
          100,
        ),
        targetRpe: readNumber(
          set.targetRpe,
          `result.proposal.sets.${index}.targetRpe`,
          6,
          10,
        ),
        adjustment: readEnum(
          set.adjustment,
          `result.proposal.sets.${index}.adjustment`,
          ['decrease', 'maintain', 'increase'] as const,
        ),
        adjustmentPercent: readNumber(
          set.adjustmentPercent,
          `result.proposal.sets.${index}.adjustmentPercent`,
          -100,
          100,
        ),
      };
    },
  );
  if (sets.length === 0) throw invalidCoachExportResult('result.proposal.sets');
  return {
    proposalType: 'next_workout',
    strategy: null,
    summary: readString(proposal.summary, 'result.proposal.summary', 1_000),
    dataQuality: null,
    confidence: null,
    sets,
    ...guardrail,
  };
};

const parseStrategyProposal = (
  value: unknown,
  guardrailValue: unknown,
): CoachExportStrengthProposal => {
  const parsed = strengthAgentOutputSchema.safeParse(value);
  if (!parsed.success) throw invalidCoachExportResult('result.proposal');
  const guardrail = parseGuardrail(guardrailValue, 'result.guardrail');
  return {
    proposalType: 'strategy',
    strategy: parsed.data.strategy,
    summary: parsed.data.userSummary,
    dataQuality: parsed.data.dataQuality,
    confidence: parsed.data.confidence,
    sets: parsed.data.sets.map((set) => ({
      exerciseName: set.exerciseName,
      weight: set.weight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      adjustment: set.adjustment,
      adjustmentPercent: null,
    })),
    ...guardrail,
  };
};

const readRejectedReason = (result: Record<string, unknown>): string | null =>
  readNullableString(result.reason, 'result.reason', 160);

export const parseStrengthCoachOutcome = (input: {
  requestType:
    | 'session_review'
    | 'next_workout_proposal'
    | 'strength_strategy_proposal';
  status: 'completed' | 'rejected';
  result: Record<string, unknown>;
}): CoachExportOutcomePatch => {
  const { requestType, status, result } = input;

  if (result.kind === 'strength-run-rejected') {
    if (status !== 'rejected') throw invalidCoachExportResult('result.kind');
    const completeness = readRecord(result.completeness, 'result.completeness');
    const completenessStatus = readEnum(
      completeness.status,
      'result.completeness.status',
      ['sufficient', 'insufficient'] as const,
    );
    return {
      resultKind: 'strength-run-rejected',
      summaryStatus:
        completenessStatus === 'insufficient' ? 'needs_input' : 'rejected',
      reasonCode: readRejectedReason(result),
    };
  }

  if (requestType === 'session_review') {
    if (status !== 'completed' || result.kind !== 'strength-session-review') {
      throw invalidCoachExportResult('result.kind');
    }
    return {
      resultKind: 'strength-session-review',
      summaryStatus: 'completed',
      strengthMetrics: parseStrengthMetrics(result.metrics, 'result.metrics'),
    };
  }

  const expectedKind =
    requestType === 'next_workout_proposal'
      ? 'strength-next-workout-proposal'
      : 'strength-strategy-proposal';
  if (result.kind !== expectedKind) throw invalidCoachExportResult('result.kind');
  const proposal =
    requestType === 'next_workout_proposal'
      ? parseMockProposal(result.proposal, result.guardrail)
      : parseStrategyProposal(result.proposal, result.guardrail);
  const requiresConfirmation =
    requestType === 'strength_strategy_proposal'
      ? readBoolean(
          result.requiresConfirmation,
          'result.requiresConfirmation',
        )
      : true;
  const applied =
    requestType === 'strength_strategy_proposal'
      ? readBoolean(result.applied, 'result.applied')
      : false;
  const expectedTerminal =
    proposal.guardrailStatus === 'blocked' ? 'rejected' : 'completed';
  if (status !== expectedTerminal) {
    throw invalidCoachExportResult('result.guardrail.status');
  }
  return {
    resultKind: expectedKind,
    summaryStatus: proposal.guardrailStatus,
    strengthMetrics: parseStrengthMetrics(result.metrics, 'result.metrics'),
    strengthProposal: proposal,
    requiresConfirmation,
    applied,
  };
};
