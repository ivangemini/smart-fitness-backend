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

class GoalQuestionClient implements StructuredModelClient {
  requests: StructuredModelRequest[] = [];

  async generateStructured(request: StructuredModelRequest) {
    this.requests.push(request);
    if (request.agentName === 'coach-question-router') {
      return {
        provider: 'test-provider',
        model: 'test-router',
        latencyMs: 1,
        output: {
          schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
          intent: 'goal_progress',
          scopes: ['goal'],
          exerciseQuery: null,
          labMarkerId: null,
          unsupportedReason: null,
          rationaleCodes: ['goal_only'],
        },
      };
    }
    return {
      provider: 'test-provider',
      model: 'test-answer',
      latencyMs: 1,
      output: {
        schemaVersion: QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
        answer:
          'Your recorded weight has moved upward while you logged two active training days this week.',
        evidenceScopes: ['goal'],
        evidenceSummary: [
          'Saved goal: gain_muscle; target weight: 75 kg.',
          'Recorded weight moved from 70 kg to 71 kg in the bounded lookback.',
        ],
        caveatCodes: [],
        dataQuality: 'sufficient',
        confidence: 0.8,
      },
    };
  }
}

describe('Coach goal question scope', () => {
  it('reads only minimal goal sources and sends minimized evidence', async () => {
    const reads: string[] = [];
    const repositories = {
      nutritionContext: {
        getFitnessProfile: async (userId: string) => {
          reads.push(`profile:${userId}`);
          return {
            id: 'profile-1',
            revision: 1n,
            dateOfBirth: null,
            calculationSex: null,
            heightCm: null,
            goal: 'gain_muscle',
            activityLevel: 'moderate',
            trainingExperience: 'intermediate',
            trainingDaysPerWeek: 4,
            targetWeightKg: 75,
            targetWeeklyWeightChangeKg: 0.25,
          };
        },
        listWeightHistory: async (userId: string) => {
          reads.push(`weights:${userId}`);
          return [
            {
              value: 70,
              unit: 'kg',
              measuredAt: new Date('2026-08-01T08:00:00.000Z'),
            },
            {
              value: 71,
              unit: 'kg',
              measuredAt: new Date('2026-08-19T08:00:00.000Z'),
            },
          ];
        },
      },
      strengthContext: {
        listRecentCompletedSessions: async (userId: string) => {
          reads.push(`sessions:${userId}`);
          return [
            {
              id: 'session-1',
              revision: 1n,
              startedAt: new Date('2026-08-18T08:00:00.000Z'),
              endedAt: new Date('2026-08-18T09:00:00.000Z'),
              durationMinutes: 60,
              notes: 'must not be exposed',
              sessionData: { private: true },
            },
            {
              id: 'session-2',
              revision: 1n,
              startedAt: new Date('2026-08-16T08:00:00.000Z'),
              endedAt: new Date('2026-08-16T09:00:00.000Z'),
              durationMinutes: 60,
              notes: null,
              sessionData: null,
            },
          ];
        },
      },
    } as unknown as RepositoryLayer;
    const client = new GoalQuestionClient();
    const service = createCoachQuestionService({} as Database, {
      modelClient: client,
      repositories,
      now: () => new Date('2026-08-19T09:00:00.000Z'),
    });

    const result = await service.askQuestion(
      'private-user-id',
      'How am I progressing toward my saved goal?',
    );

    expect(result).toMatchObject({
      status: 'answered',
      intent: 'goal_progress',
      scopes: ['goal'],
      answer: { evidenceScopes: ['goal'] },
    });
    expect(reads).toEqual([
      'profile:private-user-id',
      'weights:private-user-id',
      'sessions:private-user-id',
    ]);
    expect(client.requests).toHaveLength(2);
    const answerInput = JSON.stringify(client.requests[1]?.input);
    expect(answerInput).toContain('"goal"');
    expect(answerInput).toContain('"activeDayCount":2');
    expect(answerInput).not.toContain('private-user-id');
    expect(answerInput).not.toContain('foodEntries');
    expect(answerInput).not.toContain('workoutSets');
    expect(answerInput).not.toContain('must not be exposed');
    expect(answerInput).not.toContain('sessionData');
  });
});
