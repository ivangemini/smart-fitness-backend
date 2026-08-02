import { describe, expect, it } from 'vitest';

import type {
  StrengthAgentContext,
  StrengthAgentOutput,
} from '../agents/strength-agent.contract.js';
import {
  toStrengthStrategyValidationIssues,
  validateStrengthStrategyProposal,
} from './strength-strategy-guardrail.worker.js';

const sessionId = '11111111-1111-4111-8111-111111111111';
const firstSetId = '22222222-2222-4222-8222-222222222222';
const secondSetId = '33333333-3333-4333-8333-333333333333';

const context: StrengthAgentContext = {
  schemaVersion: 1,
  sourceSession: {
    id: sessionId,
    workoutTitle: 'Upper body',
    finishedAt: '2026-07-23T11:00:00.000Z',
    durationMinutes: 60,
    sets: [
      {
        id: firstSetId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        weight: 80,
        reps: 8,
        actualRpe: 7.5,
      },
      {
        id: secondSetId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        weight: 80,
        reps: 8,
        actualRpe: 8,
      },
    ],
  },
  deterministicMetrics: {
    previousTonnage: 1_280,
    completedSets: 2,
    totalReps: 16,
    averageActualRpe: 7.75,
    byExercise: [
      {
        exerciseId: 'bench-press',
        completedSets: 2,
        totalReps: 16,
        tonnage: 1_280,
        maxEstimatedOneRepMax: 101.33,
        averageActualRpe: 7.75,
      },
    ],
  },
  policy: {
    allowedExerciseIds: ['bench-press'],
    maximumVolumeIncreasePercent: 15,
    maximumWeightIncreasePercent: 5,
    maximumWeightDecreasePercent: 10,
    maximumRepsDelta: 2,
    minimumTargetRpe: 6,
    maximumTargetRpe: 10,
  },
};

const validOutput: StrengthAgentOutput = {
  schemaVersion: 'strength-strategy-v1',
  sourceSessionId: sessionId,
  strategy: 'progress',
  sets: [
    {
      sourceSetId: firstSetId,
      exerciseId: 'bench-press',
      exerciseName: 'Bench Press',
      weight: 82.5,
      reps: 8,
      targetRpe: 8,
      adjustment: 'increase',
      rationaleCode: 'low_recorded_rpe',
    },
    {
      sourceSetId: secondSetId,
      exerciseId: 'bench-press',
      exerciseName: 'Bench Press',
      weight: 80,
      reps: 8,
      targetRpe: 8,
      adjustment: 'maintain',
      rationaleCode: 'stable_performance',
    },
  ],
  rationaleCodes: ['primary_session_continuity', 'rpe_guided_progression'],
  caveatCodes: ['requires_confirmation', 'limitations_not_available'],
  dataQuality: 'sufficient',
  confidence: 0.83,
  userSummary:
    'Progress one set and maintain the second within deterministic limits.',
};

describe('strength strategy guardrail', () => {
  it('validates a one-to-one bounded source-set proposal', () => {
    expect(validateStrengthStrategyProposal(context, validOutput)).toEqual({
      policyVersion: 'strength-strategy-guardrail-v1',
      status: 'valid',
      proposedTonnage: 1_300,
      volumeChangePercent: 1.56,
      issues: [],
      requiresConfirmation: true,
      approvedForAutomaticApply: false,
    });
  });

  it('blocks invented source sets and exercise substitutions', () => {
    const result = validateStrengthStrategyProposal(context, {
      ...validOutput,
      sets: [
        {
          ...validOutput.sets[0]!,
          sourceSetId: '44444444-4444-4444-8444-444444444444',
          exerciseId: 'back-squat',
          exerciseName: 'Back Squat',
        },
        validOutput.sets[1]!,
      ],
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['SOURCE_SET_UNKNOWN', 'SOURCE_SET_MISSING']),
    );
  });

  it('returns typed repair issues for excessive weight, reps and volume', () => {
    const result = validateStrengthStrategyProposal(context, {
      ...validOutput,
      sets: validOutput.sets.map((set) => ({
        ...set,
        weight: 90,
        reps: 11,
        adjustment: 'increase' as const,
      })),
    });

    expect(result.status).toBe('modify');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED',
        'SET_REPS_DELTA_LIMIT_EXCEEDED',
        'VOLUME_INCREASE_LIMIT_EXCEEDED',
      ]),
    );
    expect(toStrengthStrategyValidationIssues(result)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'sets.0.weight',
          code: 'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED',
        }),
        expect.objectContaining({
          path: 'totalTonnage',
          code: 'VOLUME_INCREASE_LIMIT_EXCEEDED',
        }),
      ]),
    );
  });

  it('requires every completed source set exactly once', () => {
    const result = validateStrengthStrategyProposal(context, {
      ...validOutput,
      sets: [validOutput.sets[0]!],
    });

    expect(result.status).toBe('modify');
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'SOURCE_SET_MISSING',
          actual: secondSetId,
        }),
      ]),
    );
  });
});
