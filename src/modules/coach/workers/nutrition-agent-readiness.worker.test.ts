import { describe, expect, it } from 'vitest';

import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import { evaluateNutritionAgentReadiness } from './nutrition-agent-readiness.worker.js';

const context: NutritionCoachContext = {
  schemaVersion: 2,
  generatedAt: '2026-07-23T12:00:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  period: {
    lookbackDays: 14,
    startDate: '2026-07-10',
    endDate: '2026-07-23',
    startInclusive: '2026-07-10T00:00:00.000Z',
    endExclusive: '2026-07-24T00:00:00.000Z',
  },
  fitnessProfile: {
    id: '22222222-2222-4222-8222-222222222222',
    revision: 4,
    dateOfBirth: '2000-07-24',
    calculationSex: 'male',
    heightCm: 175,
    goal: 'fat_loss',
    activityLevel: 'moderate',
    trainingExperience: 'intermediate',
    trainingDaysPerWeek: 4,
    targetWeightKg: 68,
    targetWeeklyWeightChangeKg: -0.4,
  },
  target: null,
  latestWeight: {
    value: 70,
    unit: 'kg',
    measuredAt: '2026-07-22T08:00:00.000Z',
  },
  entries: [],
};

const metrics = {
  dataCompleteness: {
    entryCount: 12,
    trackedDays: 10,
    missingDays: 4,
    coveragePercent: 71.43,
    status: 'partial' as const,
  },
};

describe('nutrition agent readiness worker', () => {
  it('approves a complete adult deterministic context', () => {
    expect(evaluateNutritionAgentReadiness(context, metrics)).toEqual({
      policyVersion: 'nutrition-agent-readiness-v1',
      status: 'ready',
      ageYears: 25,
      profileRevision: 4,
      trackedDays: 10,
    });
  });

  it('returns stable missing-field codes instead of guessing', () => {
    const result = evaluateNutritionAgentReadiness(
      {
        ...context,
        fitnessProfile: {
          ...context.fitnessProfile!,
          dateOfBirth: null,
          activityLevel: null,
        },
        latestWeight: null,
      },
      {
        dataCompleteness: {
          ...metrics.dataCompleteness,
          trackedDays: 2,
        },
      },
    );

    expect(result).toEqual({
      policyVersion: 'nutrition-agent-readiness-v1',
      status: 'needs_input',
      missingFields: [
        'fitnessProfile.dateOfBirth',
        'fitnessProfile.activityLevel',
        'latestWeight',
        'nutritionHistory.minimumTrackedDays',
      ],
      messageCode: 'nutrition_agent_profile_incomplete',
    });
  });

  it('requires a target weekly rate for fat loss and muscle gain', () => {
    const result = evaluateNutritionAgentReadiness(
      {
        ...context,
        fitnessProfile: {
          ...context.fitnessProfile!,
          targetWeeklyWeightChangeKg: null,
        },
      },
      metrics,
    );

    expect(result).toMatchObject({
      status: 'needs_input',
      missingFields: ['fitnessProfile.targetWeeklyWeightChangeKg'],
    });
  });

  it('blocks minors and unsupported weight units', () => {
    const result = evaluateNutritionAgentReadiness(
      {
        ...context,
        fitnessProfile: {
          ...context.fitnessProfile!,
          dateOfBirth: '2010-01-01',
        },
        latestWeight: {
          ...context.latestWeight!,
          unit: 'stone',
        },
      },
      metrics,
    );

    expect(result.status).toBe('blocked');
    if (result.status !== 'blocked') return;
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'NUTRITION_AGENT_AGE_UNSUPPORTED',
      'NUTRITION_AGENT_WEIGHT_UNIT_UNSUPPORTED',
    ]);
  });

  it('accepts pounds as a supported deterministic conversion input', () => {
    const result = evaluateNutritionAgentReadiness(
      {
        ...context,
        latestWeight: {
          ...context.latestWeight!,
          value: 154.324,
          unit: 'lb',
        },
      },
      metrics,
    );

    expect(result.status).toBe('ready');
  });
});
