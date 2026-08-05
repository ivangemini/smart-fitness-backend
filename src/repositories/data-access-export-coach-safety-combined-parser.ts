import type { CoachExportCombinedSummary } from '../privacy/data-access-export-coach-contract.js';
import {
  invalidCoachExportResult,
  parseIssues,
  parseSafetySummary,
  readArray,
  readBoolean,
  readEnum,
  readNullableNumber,
  readNumber,
  readRecord,
  readString,
} from './data-access-export-coach-parser-common.js';
import type { CoachExportOutcomePatch } from './data-access-export-coach-parser-types.js';

const COMBINED_STATUSES = [
  'ready',
  'modify',
  'needs_input',
  'blocked',
] as const;

const readCombinedStatus = (
  value: unknown,
  field: string,
): (typeof COMBINED_STATUSES)[number] =>
  readEnum(value, field, COMBINED_STATUSES);

const parseCombinedReview = (
  value: unknown,
): CoachExportCombinedSummary => {
  const review = readRecord(value, 'result.review');
  const strength = readRecord(review.strength, 'result.review.strength');
  const nutrition = readRecord(review.nutrition, 'result.review.nutrition');
  const safety = readRecord(review.safety, 'result.review.safety');
  const safetyStatus = readCombinedStatus(
    safety.status,
    'result.review.safety.status',
  );
  const multiplier = readNumber(
    safety.recommendedLoadMultiplier,
    'result.review.safety.recommendedLoadMultiplier',
    0,
    1,
  );
  return {
    reviewType: 'review',
    status: readCombinedStatus(review.status, 'result.review.status'),
    strengthStatus: readEnum(
      strength.status,
      'result.review.strength.status',
      ['ready', 'needs_input'] as const,
    ),
    nutritionStatus: readEnum(
      nutrition.status,
      'result.review.nutrition.status',
      ['ready', 'needs_input'] as const,
    ),
    safetyStatus,
    maximumStrengthLoadMultiplier: multiplier,
    strengthRequiresSafetyAdjustment: multiplier < 1,
    effectiveStrengthSetCount: null,
    effectiveStrengthTonnage: null,
    nutritionChanged: null,
    pendingActions: [],
    issues: parseIssues(review.issues, 'result.review.issues', 500),
    requiresExplicitConfirmation: false,
  };
};

const parseCombinedProposal = (
  value: unknown,
): CoachExportCombinedSummary => {
  const review = readRecord(value, 'result.review');
  const strength = readRecord(review.strength, 'result.review.strength');
  const nutrition = readRecord(review.nutrition, 'result.review.nutrition');
  const safety = readRecord(review.safety, 'result.review.safety');
  const effectiveStrength = readRecord(
    review.effectiveStrength,
    'result.review.effectiveStrength',
  );
  const effectiveSets = readArray(
    effectiveStrength.sets,
    'result.review.effectiveStrength.sets',
    100,
  );
  const pendingActions = readArray(
    review.pendingActions,
    'result.review.pendingActions',
    20,
  ).map((action, index) =>
    readString(action, `result.review.pendingActions.${index}`, 160),
  );
  return {
    reviewType: 'proposal',
    status: readCombinedStatus(review.status, 'result.review.status'),
    strengthStatus: readCombinedStatus(
      strength.status,
      'result.review.strength.status',
    ),
    nutritionStatus: readCombinedStatus(
      nutrition.status,
      'result.review.nutrition.status',
    ),
    safetyStatus: readCombinedStatus(
      safety.status,
      'result.review.safety.status',
    ),
    maximumStrengthLoadMultiplier: readNumber(
      review.maximumStrengthLoadMultiplier,
      'result.review.maximumStrengthLoadMultiplier',
      0,
      1,
    ),
    strengthRequiresSafetyAdjustment: readBoolean(
      review.strengthRequiresSafetyAdjustment,
      'result.review.strengthRequiresSafetyAdjustment',
    ),
    effectiveStrengthSetCount: effectiveSets.length,
    effectiveStrengthTonnage: readNullableNumber(
      effectiveStrength.effectiveTonnage,
      'result.review.effectiveStrength.effectiveTonnage',
      0,
      1_000_000_000,
    ),
    nutritionChanged:
      nutrition.changed === null
        ? null
        : readBoolean(nutrition.changed, 'result.review.nutrition.changed'),
    pendingActions,
    issues: parseIssues(review.issues, 'result.review.issues', 500),
    requiresExplicitConfirmation: readBoolean(
      review.requiresExplicitConfirmation,
      'result.review.requiresExplicitConfirmation',
    ),
  };
};

export const parseSafetyCoachOutcome = (input: {
  status: 'completed' | 'rejected';
  result: Record<string, unknown>;
}): CoachExportOutcomePatch => {
  const expectedKind =
    input.status === 'rejected'
      ? 'safety-recovery-run-rejected'
      : 'safety-recovery-review';
  if (input.result.kind !== expectedKind) {
    throw invalidCoachExportResult('result.kind');
  }
  const safety = parseSafetySummary(
    input.result.readiness,
    'result.readiness',
  );
  const reason =
    input.status === 'rejected'
      ? readString(input.result.reason, 'result.reason', 160)
      : null;
  return {
    resultKind: expectedKind,
    summaryStatus: safety.status,
    reasonCode: reason,
    safety,
    requiresConfirmation: safety.requiresExplicitConfirmation,
    applied: false,
  };
};

export const parseCombinedCoachOutcome = (input: {
  requestType: 'combined_review' | 'combined_proposal_review';
  status: 'completed' | 'rejected';
  result: Record<string, unknown>;
}): CoachExportOutcomePatch => {
  const review =
    input.requestType === 'combined_review'
      ? parseCombinedReview(input.result.review)
      : parseCombinedProposal(input.result.review);
  const completedKind =
    input.requestType === 'combined_review'
      ? 'combined-coach-review'
      : 'combined-coach-proposal-review';
  const rejectedKind =
    input.requestType === 'combined_review'
      ? 'combined-coach-run-rejected'
      : 'combined-coach-proposal-run-rejected';
  const expectedKind =
    input.status === 'rejected' ? rejectedKind : completedKind;
  if (input.result.kind !== expectedKind) {
    throw invalidCoachExportResult('result.kind');
  }
  const terminalForReview =
    review.status === 'blocked' || review.status === 'needs_input'
      ? 'rejected'
      : 'completed';
  if (input.status !== terminalForReview) {
    throw invalidCoachExportResult('result.review.status');
  }
  const reason =
    input.status === 'rejected'
      ? readString(input.result.reason, 'result.reason', 160)
      : null;
  return {
    resultKind: expectedKind,
    summaryStatus: review.status,
    reasonCode: reason,
    combined: review,
    requiresConfirmation: review.requiresExplicitConfirmation,
    applied: false,
  };
};
