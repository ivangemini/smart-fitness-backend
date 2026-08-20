import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
} from './workers/combined-coach-proposal.worker.js';
import {
  COMBINED_COACH_REVIEW_POLICY_VERSION,
} from './workers/combined-coach-review.worker.js';

export const COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION =
  'coach-knowledge-finding-v1' as const;
export const COACH_KNOWLEDGE_FINDING_POLICY_VERSION = 1 as const;

export type CoachKnowledgeFindingDomain =
  | 'strength'
  | 'nutrition'
  | 'safety_recovery';
export type CoachKnowledgeFindingSeverity =
  | 'input_required'
  | 'warning'
  | 'modify'
  | 'hard_block';
export type CoachKnowledgeFindingRequestType =
  | 'combined_review'
  | 'combined_proposal_review';

const SOURCE_POLICY_BY_REQUEST_TYPE = {
  combined_review: COMBINED_COACH_REVIEW_POLICY_VERSION,
  combined_proposal_review: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
} as const satisfies Record<CoachKnowledgeFindingRequestType, string>;

type FindingDefinition = {
  findingCode: string;
  domain: CoachKnowledgeFindingDomain;
  severity: CoachKnowledgeFindingSeverity;
  priority: number;
  requestTypes: readonly CoachKnowledgeFindingRequestType[];
};

const FINDING_DEFINITIONS = {
  COMBINED_STRENGTH_INPUT_REQUIRED: {
    findingCode: 'combined_strength_input_required',
    domain: 'strength',
    severity: 'input_required',
    priority: 60,
    requestTypes: ['combined_review'],
  },
  COMBINED_NUTRITION_INPUT_REQUIRED: {
    findingCode: 'combined_nutrition_input_required',
    domain: 'nutrition',
    severity: 'input_required',
    priority: 60,
    requestTypes: ['combined_review'],
  },
  COMBINED_NUTRITION_COVERAGE_PARTIAL: {
    findingCode: 'combined_nutrition_coverage_partial',
    domain: 'nutrition',
    severity: 'warning',
    priority: 40,
    requestTypes: ['combined_review'],
  },
  COMBINED_RECOVERY_INPUT_REQUIRED: {
    findingCode: 'combined_recovery_input_required',
    domain: 'safety_recovery',
    severity: 'input_required',
    priority: 60,
    requestTypes: ['combined_review', 'combined_proposal_review'],
  },
  COMBINED_TRAINING_BLOCKED: {
    findingCode: 'combined_training_blocked',
    domain: 'safety_recovery',
    severity: 'hard_block',
    priority: 100,
    requestTypes: ['combined_review', 'combined_proposal_review'],
  },
  COMBINED_TRAINING_MODIFICATION_REQUIRED: {
    findingCode: 'combined_training_modification_required',
    domain: 'safety_recovery',
    severity: 'modify',
    priority: 80,
    requestTypes: ['combined_review'],
  },
  COMBINED_STRENGTH_PROPOSAL_INPUT_REQUIRED: {
    findingCode: 'combined_strength_proposal_input_required',
    domain: 'strength',
    severity: 'input_required',
    priority: 60,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_STRENGTH_PROPOSAL_BLOCKED: {
    findingCode: 'combined_strength_proposal_blocked',
    domain: 'strength',
    severity: 'hard_block',
    priority: 100,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_STRENGTH_PROPOSAL_REVIEW_REQUIRED: {
    findingCode: 'combined_strength_proposal_review_required',
    domain: 'strength',
    severity: 'modify',
    priority: 80,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_NUTRITION_PROPOSAL_INPUT_REQUIRED: {
    findingCode: 'combined_nutrition_proposal_input_required',
    domain: 'nutrition',
    severity: 'input_required',
    priority: 60,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_NUTRITION_PROPOSAL_BLOCKED: {
    findingCode: 'combined_nutrition_proposal_blocked',
    domain: 'nutrition',
    severity: 'hard_block',
    priority: 100,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_NUTRITION_PROPOSAL_REVIEW_REQUIRED: {
    findingCode: 'combined_nutrition_proposal_review_required',
    domain: 'nutrition',
    severity: 'modify',
    priority: 80,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_NUTRITION_ENERGY_CHANGE_REVIEW_REQUIRED: {
    findingCode: 'combined_nutrition_energy_change_review_required',
    domain: 'nutrition',
    severity: 'modify',
    priority: 80,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_SAFETY_LOAD_CEILING_REQUIRED: {
    findingCode: 'combined_safety_load_ceiling_required',
    domain: 'safety_recovery',
    severity: 'modify',
    priority: 80,
    requestTypes: ['combined_proposal_review'],
  },
  COMBINED_MOVEMENT_RESTRICTION_UNRESOLVED: {
    findingCode: 'combined_movement_restriction_unresolved',
    domain: 'safety_recovery',
    severity: 'hard_block',
    priority: 100,
    requestTypes: ['combined_proposal_review'],
  },
} as const satisfies Record<string, FindingDefinition>;

export type CoachKnowledgeSourceIssueCode = keyof typeof FINDING_DEFINITIONS;
export type CoachKnowledgeFindingCode =
  (typeof FINDING_DEFINITIONS)[CoachKnowledgeSourceIssueCode]['findingCode'];

export type CoachKnowledgeFinding = {
  schemaVersion: typeof COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION;
  findingId: string;
  findingCode: CoachKnowledgeFindingCode;
  findingPolicyVersion: typeof COACH_KNOWLEDGE_FINDING_POLICY_VERSION;
  priority: number;
  sourceRunId: string;
  sourcePolicyVersion: string;
  sourceIssueCode: CoachKnowledgeSourceIssueCode;
  domain: CoachKnowledgeFindingDomain;
  severity: CoachKnowledgeFindingSeverity;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isRequestType = (
  value: unknown,
): value is CoachKnowledgeFindingRequestType =>
  value === 'combined_review' || value === 'combined_proposal_review';

const isSourceIssueCode = (
  value: unknown,
): value is CoachKnowledgeSourceIssueCode =>
  typeof value === 'string' && value in FINDING_DEFINITIONS;

const expectedResultKind = (
  requestType: CoachKnowledgeFindingRequestType,
  status: 'completed' | 'rejected',
): string => {
  if (requestType === 'combined_review') {
    return status === 'completed'
      ? 'combined-coach-review'
      : 'combined-coach-run-rejected';
  }
  return status === 'completed'
    ? 'combined-coach-proposal-review'
    : 'combined-coach-proposal-run-rejected';
};

const readPersistedRun = (value: unknown): Record<string, unknown> | null => {
  if (!isRecord(value) || !isRecord(value.run)) return null;
  if (!Array.isArray(value.agentRuns)) return null;
  return value.run;
};

export const deriveCoachKnowledgeFindings = (
  value: unknown,
): CoachKnowledgeFinding[] => {
  const run = readPersistedRun(value);
  if (!run) return [];
  if (typeof run.id !== 'string' || !UUID_PATTERN.test(run.id)) return [];
  if (run.domain !== 'combined' || !isRequestType(run.requestType)) {
    return [];
  }
  if (run.status !== 'completed' && run.status !== 'rejected') return [];
  if (!isRecord(run.policyVersions) || !isRecord(run.result)) return [];

  const requestType = run.requestType;
  const sourcePolicyVersion = SOURCE_POLICY_BY_REQUEST_TYPE[requestType];
  if (run.policyVersions.finalGuardrail !== sourcePolicyVersion) return [];
  if (run.result.kind !== expectedResultKind(requestType, run.status)) {
    return [];
  }
  if (!isRecord(run.result.review)) return [];
  const review = run.result.review;
  if (
    review.policyVersion !== sourcePolicyVersion ||
    !Array.isArray(review.issues)
  ) {
    return [];
  }

  const seen = new Set<CoachKnowledgeSourceIssueCode>();
  const findings: CoachKnowledgeFinding[] = [];
  for (const issue of review.issues) {
    if (!isRecord(issue) || !isSourceIssueCode(issue.code)) return [];
    const definition = FINDING_DEFINITIONS[issue.code];
    const allowedRequestTypes: readonly CoachKnowledgeFindingRequestType[] =
      definition.requestTypes;
    if (!allowedRequestTypes.includes(requestType)) return [];
    if (
      issue.domain !== definition.domain ||
      issue.severity !== definition.severity ||
      typeof issue.message !== 'string' ||
      seen.has(issue.code)
    ) {
      return [];
    }
    seen.add(issue.code);
    findings.push({
      schemaVersion: COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION,
      findingId: `${run.id}:${definition.findingCode}`,
      findingCode: definition.findingCode,
      findingPolicyVersion: COACH_KNOWLEDGE_FINDING_POLICY_VERSION,
      priority: definition.priority,
      sourceRunId: run.id,
      sourcePolicyVersion,
      sourceIssueCode: issue.code,
      domain: definition.domain,
      severity: definition.severity,
    });
  }

  return findings.sort(
    (left, right) =>
      right.priority - left.priority ||
      left.findingCode.localeCompare(right.findingCode),
  );
};
