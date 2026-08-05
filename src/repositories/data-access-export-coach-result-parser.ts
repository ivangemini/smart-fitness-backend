import type {
  CoachDomain,
  CoachRequestType,
  CoachRunStatus,
} from '../schema/coach/coach-runs.js';
import type { CoachExportOutcome } from '../privacy/data-access-export-coach-contract.js';
import {
  invalidCoachExportResult,
  readRecord,
  readString,
} from './data-access-export-coach-parser-common.js';
import { parseNutritionCoachOutcome } from './data-access-export-coach-nutrition-parser.js';
import {
  parseSafetyCoachOutcome,
  parseCombinedCoachOutcome,
} from './data-access-export-coach-safety-combined-parser.js';
import { parseStrengthCoachOutcome } from './data-access-export-coach-strength-parser.js';
import type { CoachExportOutcomePatch } from './data-access-export-coach-parser-types.js';

const emptyOutcome = (): CoachExportOutcome => ({
  resultKind: null,
  summaryStatus: null,
  reasonCode: null,
  errorCode: null,
  strengthMetrics: null,
  strengthProposal: null,
  nutritionMetrics: null,
  nutritionEnergy: null,
  nutritionProposal: null,
  safety: null,
  combined: null,
  requiresConfirmation: false,
  applied: null,
  automaticApplication: false,
});

const EXPECTED_DOMAIN: Record<CoachRequestType, CoachDomain> = {
  session_review: 'strength',
  next_workout_proposal: 'strength',
  strength_strategy_proposal: 'strength',
  nutrition_review: 'nutrition',
  nutrition_target_proposal: 'nutrition',
  nutrition_strategy_proposal: 'nutrition',
  safety_recovery_review: 'safety_recovery',
  combined_review: 'combined',
  combined_proposal_review: 'combined',
};

const assertDomain = (
  domain: CoachDomain,
  requestType: CoachRequestType,
): void => {
  if (EXPECTED_DOMAIN[requestType] !== domain) {
    throw invalidCoachExportResult('run.domain');
  }
};

const parseTerminalResult = (input: {
  domain: CoachDomain;
  requestType: CoachRequestType;
  status: 'completed' | 'rejected';
  result: Record<string, unknown>;
}): CoachExportOutcomePatch => {
  if (input.domain === 'strength') {
    return parseStrengthCoachOutcome({
      requestType: input.requestType as
        | 'session_review'
        | 'next_workout_proposal'
        | 'strength_strategy_proposal',
      status: input.status,
      result: input.result,
    });
  }
  if (input.domain === 'nutrition') {
    return parseNutritionCoachOutcome({
      requestType: input.requestType as
        | 'nutrition_review'
        | 'nutrition_target_proposal'
        | 'nutrition_strategy_proposal',
      status: input.status,
      result: input.result,
    });
  }
  if (input.domain === 'safety_recovery') {
    if (input.requestType !== 'safety_recovery_review') {
      throw invalidCoachExportResult('run.requestType');
    }
    return parseSafetyCoachOutcome({
      status: input.status,
      result: input.result,
    });
  }
  if (
    input.requestType !== 'combined_review' &&
    input.requestType !== 'combined_proposal_review'
  ) {
    throw invalidCoachExportResult('run.requestType');
  }
  return parseCombinedCoachOutcome({
    requestType: input.requestType,
    status: input.status,
    result: input.result,
  });
};

export const parseCoachExportOutcome = (input: {
  domain: CoachDomain;
  requestType: CoachRequestType;
  status: CoachRunStatus;
  result: unknown;
  error: unknown;
}): CoachExportOutcome => {
  assertDomain(input.domain, input.requestType);
  const base = emptyOutcome();

  if (input.status === 'queued' || input.status === 'running') {
    if (input.result !== null || input.error !== null) {
      throw invalidCoachExportResult('run.nonTerminalPayload');
    }
    return base;
  }

  if (input.status === 'failed') {
    if (input.result !== null) throw invalidCoachExportResult('run.result');
    const error = readRecord(input.error, 'run.error');
    return {
      ...base,
      summaryStatus: 'failed',
      errorCode: readString(error.code, 'run.error.code', 160),
    };
  }

  if (input.error !== null) throw invalidCoachExportResult('run.error');
  const result = readRecord(input.result, 'run.result');
  const patch = parseTerminalResult({
    domain: input.domain,
    requestType: input.requestType,
    status: input.status,
    result,
  });
  return { ...base, ...patch, automaticApplication: false };
};
