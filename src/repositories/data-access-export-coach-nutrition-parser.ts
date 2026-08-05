import { nutritionAgentOutputSchema } from '../modules/coach/agents/nutrition-agent.contract.js';
import type {
  CoachExportNutritionMetrics,
  CoachExportNutritionProposal,
} from '../privacy/data-access-export-coach-contract.js';
import {
  invalidCoachExportResult,
  parseNutritionEnergy,
  parseNutritionMetrics,
  parseNutritionTotals,
  readBoolean,
  readEnum,
  readNullableString,
  readRecord,
  readString,
} from './data-access-export-coach-parser-common.js';
import { parseNutritionChanges } from './data-access-export-coach-nutrition-changes.js';
import type { CoachExportOutcomePatch } from './data-access-export-coach-parser-types.js';

const parseGuardrailStatus = (
  value: unknown,
  field: string,
): 'valid' | 'modify' | 'blocked' => {
  const guardrail = readRecord(value, field);
  return readEnum(guardrail.status, `${field}.status`, [
    'valid',
    'modify',
    'blocked',
  ] as const);
};

const inferAvailability = (
  metricsValue: unknown,
  result: Record<string, unknown>,
): { targetAvailable: boolean; latestWeightAvailable: boolean } => {
  const metrics = readRecord(metricsValue, 'result.metrics');
  const targetAvailable =
    typeof result.targetAvailable === 'boolean'
      ? result.targetAvailable
      : metrics.targetComparison !== null && metrics.targetComparison !== undefined;
  const latestWeightAvailable =
    typeof result.latestWeightAvailable === 'boolean'
      ? result.latestWeightAvailable
      : metrics.proteinPerKg !== null && metrics.proteinPerKg !== undefined;
  return { targetAvailable, latestWeightAvailable };
};

const parseMetrics = (
  result: Record<string, unknown>,
): CoachExportNutritionMetrics => {
  const availability = inferAvailability(result.metrics, result);
  return parseNutritionMetrics(result.metrics, 'result.metrics', {
    targetAvailable: availability.targetAvailable,
    latestWeightAvailable: availability.latestWeightAvailable,
    agentReadiness: result.agentReadiness,
  });
};

const parseTargetProposal = (
  value: unknown,
  guardrailValue: unknown,
): CoachExportNutritionProposal => {
  const proposal = readRecord(value, 'result.proposal');
  const guardrailStatus = parseGuardrailStatus(
    guardrailValue,
    'result.guardrail',
  );
  return {
    proposalType: 'target_reconciliation',
    strategy: null,
    currentTargets: parseNutritionTotals(
      proposal.currentTargets,
      'result.proposal.currentTargets',
    ),
    proposedTargets: parseNutritionTotals(
      proposal.proposedTargets,
      'result.proposal.proposedTargets',
    ),
    changes: parseNutritionChanges(
      proposal.changes,
      'result.proposal.changes',
    ),
    changed: readBoolean(proposal.changed, 'result.proposal.changed'),
    reasonCode: readString(proposal.reason, 'result.proposal.reason', 160),
    adjustmentCadenceDays: null,
    dataQuality: null,
    confidence: null,
    userSummary: null,
    guardrailStatus,
  };
};

const parseStrategyProposal = (
  value: unknown,
  guardrailValue: unknown,
): CoachExportNutritionProposal => {
  const parsed = nutritionAgentOutputSchema.safeParse(value);
  if (!parsed.success) throw invalidCoachExportResult('result.proposal');
  return {
    proposalType: 'strategy',
    strategy: parsed.data.strategy,
    currentTargets: null,
    proposedTargets: {
      calories: parsed.data.calorieTarget,
      protein: parsed.data.macros.protein,
      carbs: parsed.data.macros.carbs,
      fats: parsed.data.macros.fats,
    },
    changes: null,
    changed: null,
    reasonCode: null,
    adjustmentCadenceDays: parsed.data.adjustmentCadenceDays,
    dataQuality: parsed.data.dataQuality,
    confidence: parsed.data.confidence,
    userSummary: parsed.data.userSummary,
    guardrailStatus: parseGuardrailStatus(
      guardrailValue,
      'result.guardrail',
    ),
  };
};

const rejectedSummaryStatus = (
  reason: string | null,
): 'needs_input' | 'blocked' | 'rejected' => {
  if (reason === 'nutrition_agent_context_blocked') return 'blocked';
  if (
    reason === 'insufficient_logged_days' ||
    reason === 'nutrition_agent_needs_input' ||
    reason === 'nutrition_target_unavailable'
  ) {
    return 'needs_input';
  }
  return 'rejected';
};

export const parseNutritionCoachOutcome = (input: {
  requestType:
    | 'nutrition_review'
    | 'nutrition_target_proposal'
    | 'nutrition_strategy_proposal';
  status: 'completed' | 'rejected';
  result: Record<string, unknown>;
}): CoachExportOutcomePatch => {
  const { requestType, status, result } = input;

  if (result.kind === 'nutrition-run-rejected') {
    if (status !== 'rejected') throw invalidCoachExportResult('result.kind');
    const reason = readNullableString(result.reason, 'result.reason', 160);
    return {
      resultKind: 'nutrition-run-rejected',
      summaryStatus: rejectedSummaryStatus(reason),
      reasonCode: reason,
      nutritionMetrics: parseMetrics(result),
      nutritionEnergy: parseNutritionEnergy(
        result.energyMetrics,
        'result.energyMetrics',
      ),
    };
  }

  if (requestType === 'nutrition_review') {
    if (status !== 'completed' || result.kind !== 'nutrition-review') {
      throw invalidCoachExportResult('result.kind');
    }
    const metrics = parseMetrics(result);
    return {
      resultKind: 'nutrition-review',
      summaryStatus: metrics.agentReadiness ?? 'completed',
      nutritionMetrics: metrics,
      nutritionEnergy: parseNutritionEnergy(
        result.energyMetrics,
        'result.energyMetrics',
      ),
    };
  }

  const expectedKind =
    requestType === 'nutrition_target_proposal'
      ? 'nutrition-target-proposal'
      : 'nutrition-strategy-proposal';
  if (result.kind !== expectedKind) throw invalidCoachExportResult('result.kind');
  const proposal =
    requestType === 'nutrition_target_proposal'
      ? parseTargetProposal(result.proposal, result.guardrail)
      : parseStrategyProposal(result.proposal, result.guardrail);
  const expectedTerminal =
    proposal.guardrailStatus === 'valid' ? 'completed' : 'rejected';
  if (status !== expectedTerminal) {
    throw invalidCoachExportResult('result.guardrail.status');
  }
  return {
    resultKind: expectedKind,
    summaryStatus: proposal.guardrailStatus,
    nutritionMetrics: parseMetrics(result),
    nutritionEnergy: parseNutritionEnergy(
      result.energyMetrics,
      'result.energyMetrics',
    ),
    nutritionProposal: proposal,
    requiresConfirmation: readBoolean(
      result.requiresConfirmation,
      'result.requiresConfirmation',
    ),
    applied: readBoolean(result.applied, 'result.applied'),
  };
};
