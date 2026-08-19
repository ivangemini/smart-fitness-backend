import { describe, expect, it } from 'vitest';

import type { Database } from '../../db/client.js';
import {
  QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
  QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  type StructuredModelClient,
  type StructuredModelRequest,
} from '../../modules/coach/agents/index.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import { createCoachQuestionService } from './coach-question-service.js';

class QuestionClient implements StructuredModelClient {
  requests: StructuredModelRequest[] = [];

  constructor(private readonly unsupported = false) {}

  async generateStructured(request: StructuredModelRequest) {
    this.requests.push(request);
    if (request.agentName === 'coach-question-router') {
      return {
        provider: 'test-provider',
        model: 'test-router',
        latencyMs: 2,
        output: this.unsupported
          ? {
              schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
              intent: 'unsupported',
              scopes: [],
              exerciseQuery: null,
              labMarkerId: null,
              unsupportedReason: 'outside_coach_scope',
              rationaleCodes: ['outside_supported_scope'],
            }
          : {
              schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
              intent: 'strength_progress',
              scopes: ['strength'],
              exerciseQuery: null,
              labMarkerId: null,
              unsupportedReason: null,
              rationaleCodes: ['strength_only'],
            },
      };
    }
    return {
      provider: 'test-provider',
      model: 'test-answer',
      latencyMs: 3,
      output: {
        schemaVersion: QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
        answer:
          'There is not enough completed strength history here to establish a reliable trend yet.',
        evidenceScopes: ['strength'],
        evidenceSummary: ['No completed strength sessions were available.'],
        caveatCodes: ['limited_history'],
        dataQuality: 'limited',
        confidence: 0.3,
      },
    };
  }
}

const fakeDb = {} as Database;

const createRepositories = (readUsers: string[]) =>
  ({
    strengthContext: {
      listRecentCompletedSessions: async (userId: string) => {
        readUsers.push(userId);
        return [];
      },
      getLatestWeight: async (userId: string) => {
        readUsers.push(userId);
        return null;
      },
      getCompletedSessionById: async () => null,
      listSetsForSessions: async (userId: string) => {
        readUsers.push(userId);
        return [];
      },
    },
  }) as unknown as RepositoryLayer;

describe('createCoachQuestionService', () => {
  it('routes first, reads only the selected scope, and sends minimized evidence to the answer model', async () => {
    const client = new QuestionClient();
    const readUsers: string[] = [];
    const service = createCoachQuestionService(fakeDb, {
      modelClient: client,
      repositories: createRepositories(readUsers),
      now: () => new Date('2026-08-19T03:00:00.000Z'),
    });

    const result = await service.askQuestion(
      'private-user-id',
      'How has my strength been going?',
    );

    expect(result).toMatchObject({
      schemaVersion: 1,
      status: 'answered',
      intent: 'strength_progress',
      scopes: ['strength'],
      answer: {
        evidenceScopes: ['strength'],
        dataQuality: 'limited',
      },
    });
    expect(readUsers).toEqual([
      'private-user-id',
      'private-user-id',
      'private-user-id',
    ]);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[0]?.input).toEqual({
      question: 'How has my strength been going?',
      availableScopes: [
        'strength',
        'nutrition',
        'safety_recovery',
        'labs',
        'goal',
      ],
    });
    const answerInput = JSON.stringify(client.requests[1]?.input);
    expect(answerInput).not.toContain('private-user-id');
    expect(answerInput).not.toContain('rationaleCodes');
    expect(answerInput).not.toContain('provider');
  });

  it('returns unsupported before reading any user-scoped context or invoking the answer model', async () => {
    const client = new QuestionClient(true);
    const readUsers: string[] = [];
    const service = createCoachQuestionService(fakeDb, {
      modelClient: client,
      repositories: createRepositories(readUsers),
    });

    await expect(
      service.askQuestion('private-user-id', 'Tell me something unrelated.'),
    ).resolves.toEqual({
      schemaVersion: 1,
      status: 'unsupported',
      reason: 'outside_coach_scope',
    });
    expect(readUsers).toEqual([]);
    expect(client.requests).toHaveLength(1);
  });
});
