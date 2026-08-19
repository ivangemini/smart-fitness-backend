import { describe, expect, it } from 'vitest';

import type { CoachQuestionEvidence } from '../question-evidence.js';
import type {
  StructuredModelClient,
  StructuredModelRequest,
} from './structured-model-client.js';
import { answerCoachQuestion } from './question-answer-runner.js';
import { QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION } from './question-answer.contract.js';
import {
  QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  type CoachQuestionRouterOutput,
} from './question-router.contract.js';

class AnswerClient implements StructuredModelClient {
  requests: StructuredModelRequest[] = [];
  constructor(private readonly scopes: string[] = ['strength']) {}

  async generateStructured(request: StructuredModelRequest) {
    this.requests.push(request);
    return {
      provider: 'test-provider',
      model: 'test-model',
      latencyMs: 4,
      output: {
        schemaVersion: QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
        answer:
          'Your recorded strength evidence is limited, so I would not call this a confirmed plateau yet.',
        evidenceScopes: this.scopes,
        evidenceSummary: ['One bounded strength-history slice was available.'],
        caveatCodes: ['limited_history'],
        dataQuality: 'limited',
        confidence: 0.55,
      },
    };
  }
}

const route: CoachQuestionRouterOutput = {
  schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  intent: 'strength_progress',
  scopes: ['strength'],
  exerciseQuery: 'Pull-up',
  labMarkerId: null,
  unsupportedReason: null,
  rationaleCodes: ['strength_only', 'exercise_named'],
};

const evidence: CoachQuestionEvidence = {
  schemaVersion: 1,
  scopes: ['strength'],
  strength: {
    period: {
      sessionCount: 1,
      earliestStartedAt: '2026-08-18T09:00:00.000Z',
      latestFinishedAt: '2026-08-18T10:00:00.000Z',
    },
    exerciseResolution: {
      query: 'Pull-up',
      matched: false,
      canonicalNames: [],
    },
    latestWeight: null,
    sessions: [],
  },
};

describe('answerCoachQuestion', () => {
  it('sends only approved route fields plus minimized evidence to the answer model', async () => {
    const client = new AnswerClient();
    const result = await answerCoachQuestion({
      client,
      question: 'Why have my pull-ups stalled?',
      route,
      evidence,
    });

    expect(result.answer).toMatchObject({
      evidenceScopes: ['strength'],
      dataQuality: 'limited',
    });
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.input).toEqual({
      question: 'Why have my pull-ups stalled?',
      route: {
        intent: 'strength_progress',
        scopes: ['strength'],
        exerciseQuery: 'Pull-up',
        labMarkerId: null,
      },
      evidence,
    });
    expect(JSON.stringify(client.requests[0]?.input)).not.toContain(
      'rationaleCodes',
    );
  });

  it('rejects an evidence-scope mismatch before calling the model', async () => {
    const client = new AnswerClient();
    await expect(
      answerCoachQuestion({
        client,
        question: 'Why have my pull-ups stalled?',
        route,
        evidence: { schemaVersion: 1, scopes: [] },
      }),
    ).rejects.toMatchObject({
      code: 'COACH_QUESTION_EVIDENCE_SCOPE_MISMATCH',
    });
    expect(client.requests).toHaveLength(0);
  });

  it('never calls the answer model for an unsupported route', async () => {
    const client = new AnswerClient();
    await expect(
      answerCoachQuestion({
        client,
        question: 'Tell me something unrelated.',
        route: {
          schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
          intent: 'unsupported',
          scopes: [],
          exerciseQuery: null,
          labMarkerId: null,
          unsupportedReason: 'outside_coach_scope',
          rationaleCodes: ['outside_supported_scope'],
        },
        evidence: { schemaVersion: 1, scopes: [] },
      }),
    ).rejects.toMatchObject({ code: 'COACH_QUESTION_UNSUPPORTED' });
    expect(client.requests).toHaveLength(0);
  });

  it('rejects model output that references evidence outside the approved route', async () => {
    const client = new AnswerClient(['nutrition']);
    await expect(
      answerCoachQuestion({
        client,
        question: 'Why have my pull-ups stalled?',
        route,
        evidence,
      }),
    ).rejects.toMatchObject({ code: 'COACH_STRUCTURED_OUTPUT_INVALID' });
    expect(client.requests).toHaveLength(2);
  });
});
