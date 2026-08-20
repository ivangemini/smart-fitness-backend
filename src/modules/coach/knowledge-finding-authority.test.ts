import { describe, expect, it } from 'vitest';

import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
} from './workers/combined-coach-proposal.worker.js';
import {
  COMBINED_COACH_REVIEW_POLICY_VERSION,
} from './workers/combined-coach-review.worker.js';
import {
  COACH_KNOWLEDGE_FINDING_POLICY_VERSION,
  COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION,
  deriveCoachKnowledgeFindings,
} from './knowledge-finding-authority.js';

const runId = '11111111-1111-4111-8111-111111111111';

const envelope = (run: Record<string, unknown>) => ({
  run,
  agentRuns: [],
});

const combinedReviewRun = (issues: unknown[]) =>
  envelope({
    id: runId,
    domain: 'combined',
    requestType: 'combined_review',
    status: 'completed',
    policyVersions: {
      finalGuardrail: COMBINED_COACH_REVIEW_POLICY_VERSION,
    },
    result: {
      kind: 'combined-coach-review',
      review: {
        policyVersion: COMBINED_COACH_REVIEW_POLICY_VERSION,
        issues,
      },
      childRunIds: {},
    },
  });

const combinedProposalRun = (issues: unknown[]) =>
  envelope({
    id: runId,
    domain: 'combined',
    requestType: 'combined_proposal_review',
    status: 'completed',
    policyVersions: {
      finalGuardrail: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
    },
    result: {
      kind: 'combined-coach-proposal-review',
      review: {
        policyVersion: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
        issues,
      },
      childRunIds: {},
    },
  });

describe('Coach Knowledge finding authority', () => {
  it('normalizes exact deterministic Combined Review issue identities', () => {
    const findings = deriveCoachKnowledgeFindings(
      combinedReviewRun([
        {
          code: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
          severity: 'warning',
          domain: 'nutrition',
          message: 'Presentation text is not finding identity.',
        },
        {
          code: 'COMBINED_TRAINING_MODIFICATION_REQUIRED',
          severity: 'modify',
          domain: 'safety_recovery',
          message: 'Load modification is required.',
        },
      ]),
    );

    expect(findings).toEqual([
      {
        schemaVersion: COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION,
        findingId: `${runId}:combined_training_modification_required`,
        findingCode: 'combined_training_modification_required',
        findingPolicyVersion: COACH_KNOWLEDGE_FINDING_POLICY_VERSION,
        priority: 80,
        sourceRunId: runId,
        sourcePolicyVersion: COMBINED_COACH_REVIEW_POLICY_VERSION,
        sourceIssueCode: 'COMBINED_TRAINING_MODIFICATION_REQUIRED',
        domain: 'safety_recovery',
        severity: 'modify',
      },
      {
        schemaVersion: COACH_KNOWLEDGE_FINDING_SCHEMA_VERSION,
        findingId: `${runId}:combined_nutrition_coverage_partial`,
        findingCode: 'combined_nutrition_coverage_partial',
        findingPolicyVersion: COACH_KNOWLEDGE_FINDING_POLICY_VERSION,
        priority: 40,
        sourceRunId: runId,
        sourcePolicyVersion: COMBINED_COACH_REVIEW_POLICY_VERSION,
        sourceIssueCode: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
        domain: 'nutrition',
        severity: 'warning',
      },
    ]);
  });

  it(
    'normalizes exact deterministic Combined Proposal issue identities',
    () => {
      const findings = deriveCoachKnowledgeFindings(
        combinedProposalRun([
          {
            code: 'COMBINED_MOVEMENT_RESTRICTION_UNRESOLVED',
            severity: 'hard_block',
            domain: 'safety_recovery',
            message: 'Movement restriction must be resolved.',
          },
          {
            code: 'COMBINED_NUTRITION_ENERGY_CHANGE_REVIEW_REQUIRED',
            severity: 'modify',
            domain: 'nutrition',
            message: 'Energy change requires review.',
          },
        ]),
      );

      expect(findings.map((finding) => finding.findingCode)).toEqual([
        'combined_movement_restriction_unresolved',
        'combined_nutrition_energy_change_review_required',
      ]);
      expect(findings.map((finding) => finding.sourcePolicyVersion)).toEqual([
        COMBINED_COACH_PROPOSAL_POLICY_VERSION,
        COMBINED_COACH_PROPOSAL_POLICY_VERSION,
      ]);
    },
  );

  it('accepts deterministic issues from rejected Combined runs', () => {
    const input = combinedReviewRun([
      {
        code: 'COMBINED_TRAINING_BLOCKED',
        severity: 'hard_block',
        domain: 'safety_recovery',
        message: 'Training is blocked.',
      },
    ]);
    input.run.status = 'rejected';
    const result = input.run.result as Record<string, unknown>;
    result.kind = 'combined-coach-run-rejected';

    expect(deriveCoachKnowledgeFindings(input)).toHaveLength(1);
  });

  it('fails closed for a raw run row without the repository envelope', () => {
    expect(
      deriveCoachKnowledgeFindings(combinedReviewRun([]).run),
    ).toEqual([]);
  });

  it('fails closed for an unknown or model-invented issue code', () => {
    expect(
      deriveCoachKnowledgeFindings(
        combinedReviewRun([
          {
            code: 'MODEL_SAYS_READ_THIS',
            severity: 'warning',
            domain: 'nutrition',
            message: 'Invented by free-form output.',
          },
        ]),
      ),
    ).toEqual([]);
  });

  it(
    'fails closed when a known code carries the wrong domain or severity',
    () => {
      expect(
        deriveCoachKnowledgeFindings(
          combinedReviewRun([
            {
              code: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
              severity: 'hard_block',
              domain: 'strength',
              message: 'Tampered metadata.',
            },
          ]),
        ),
      ).toEqual([]);
    },
  );

  it('fails closed on duplicate issue identities', () => {
    const issue = {
      code: 'COMBINED_RECOVERY_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'safety_recovery',
      message: 'Recovery input is required.',
    };
    expect(
      deriveCoachKnowledgeFindings(combinedReviewRun([issue, issue])),
    ).toEqual([]);
  });

  it(
    'fails closed when the persisted source policy does not match the current reviewed policy',
    () => {
      const input = combinedProposalRun([]);
      input.run.policyVersions = {
        finalGuardrail: 'combined-coach-proposal-v2',
      };
      expect(deriveCoachKnowledgeFindings(input)).toEqual([]);
    },
  );

  it(
    'fails closed when result kind and request type provenance disagree',
    () => {
      const input = combinedReviewRun([]);
      const result = input.run.result as Record<string, unknown>;
      result.kind = 'combined-coach-proposal-review';
      expect(deriveCoachKnowledgeFindings(input)).toEqual([]);
    },
  );

  it(
    'does not treat local/mobile-shaped insight labels as backend findings',
    () => {
      expect(
        deriveCoachKnowledgeFindings({
          kind: 'nutrition_adherence',
          message: 'Local Proactive Coach card',
        }),
      ).toEqual([]);
    },
  );
});
