import { describe, expect, it, vi } from 'vitest';

import {
  createNutritionAgentDefinition,
  createStrengthAgentDefinition,
  runStructuredSubagent,
  STRUCTURED_SUBAGENT_REJECTED_CODE,
  type NutritionAgentContext,
  type NutritionAgentOutput,
  type StrengthAgentContext,
  type StrengthAgentOutput,
  type StructuredModelClient,
} from './index.js';

const nutritionContext: NutritionAgentContext = {
  schemaVersion: 1,
  goal: 'fat_loss',
  currentTarget: { calories: 2_200, protein: 170, carbs: 250, fats: 70 },
  deterministicMetrics: {
    bmrCalories: 1_669,
    tdeeCalories: 2_587,
    goalAdjustedCalories: 2_147,
    permissibleCalories: { min: 2_047, max: 2_247 },
    proteinGrams: { min: 126, max: 168 },
    fatGrams: { min: 42, max: 70 },
  },
  adherence: {
    lookbackDays: 14,
    trackedDays: 10,
    coveragePercent: 71.43,
    averageTrackedCalories: 2_240,
    averageTrackedProtein: 168,
    weightTrendKgPerWeek: null,
  },
  policy: {
    maximumCalorieChange: 150,
    minimumAdjustmentCadenceDays: 7,
    maximumAdjustmentCadenceDays: 21,
  },
};

const validNutritionOutput: NutritionAgentOutput = {
  schemaVersion: 'nutrition-strategy-v1',
  strategy: 'reduce',
  calorieTarget: 2_200,
  macros: { protein: 160, carbs: 250, fats: 62 },
  adjustmentCadenceDays: 14,
  rationaleCodes: ['goal_energy_delta', 'current_target_continuity'],
  caveatCodes: ['target_requires_confirmation'],
  dataQuality: 'sufficient',
  confidence: 0.82,
  userSummary:
    'Keep calories stable while preserving protein and fat policy ranges.',
};

const invalidNutritionOutput: NutritionAgentOutput = {
  ...validNutritionOutput,
  calorieTarget: 2_400,
  macros: { protein: 100, carbs: 300, fats: 35 },
  adjustmentCadenceDays: 30,
};

const sessionId = '11111111-1111-4111-8111-111111111111';
const firstSetId = '22222222-2222-4222-8222-222222222222';
const secondSetId = '33333333-3333-4333-8333-333333333333';

const strengthContext: StrengthAgentContext = {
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

const validStrengthOutput: StrengthAgentOutput = {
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

const invalidStrengthOutput: StrengthAgentOutput = {
  ...validStrengthOutput,
  sets: validStrengthOutput.sets.map((set) => ({
    ...set,
    weight: 90,
    reps: 11,
    adjustment: 'increase' as const,
  })),
};

const response = (output: unknown) => ({
  provider: 'fixture',
  model: 'fixture-model',
  output,
  latencyMs: 5,
  usage: { inputTokens: 10, outputTokens: 5 },
});

describe('domain structured-output repair loops', () => {
  it('repairs a Nutrition output rejected by deterministic guardrails', async () => {
    const generateStructured = vi
      .fn()
      .mockResolvedValueOnce(response(invalidNutritionOutput))
      .mockResolvedValueOnce(response(validNutritionOutput));
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      definition: createNutritionAgentDefinition(nutritionContext),
      context: nutritionContext,
    });

    expect(result).toMatchObject({ attempts: 2, output: validNutritionOutput });
    expect(generateStructured.mock.calls[0]?.[0]).toMatchObject({
      modelProfile: 'nutrition',
      attempt: 1,
      validationIssues: [],
    });
    expect(generateStructured.mock.calls[1]?.[0]).toMatchObject({
      modelProfile: 'nutrition',
      attempt: 2,
      validationIssues: expect.arrayContaining([
        expect.objectContaining({
          path: 'calorieTarget',
          code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
        }),
        expect.objectContaining({
          path: 'macros',
          code: 'NUTRITION_STRATEGY_MACRO_CALORIES_BLOCKED',
        }),
      ]),
    });
  });

  it('rejects Nutrition after three guardrail-invalid outputs', async () => {
    const generateStructured = vi.fn(async () =>
      response(invalidNutritionOutput),
    );
    const client = { generateStructured } as StructuredModelClient;

    await expect(
      runStructuredSubagent({
        client,
        definition: createNutritionAgentDefinition(nutritionContext),
        context: nutritionContext,
      }),
    ).rejects.toMatchObject({
      code: STRUCTURED_SUBAGENT_REJECTED_CODE,
      agentName: 'nutrition-strategy-agent',
      attempts: 3,
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
        }),
      ]),
    });
    expect(generateStructured).toHaveBeenCalledTimes(3);
  });

  it('repairs a Strength output rejected by deterministic guardrails', async () => {
    const generateStructured = vi
      .fn()
      .mockResolvedValueOnce(response(invalidStrengthOutput))
      .mockResolvedValueOnce(response(validStrengthOutput));
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      definition: createStrengthAgentDefinition(strengthContext),
      context: strengthContext,
    });

    expect(result).toMatchObject({ attempts: 2, output: validStrengthOutput });
    expect(generateStructured.mock.calls[0]?.[0]).toMatchObject({
      modelProfile: 'strength',
      attempt: 1,
      validationIssues: [],
    });
    expect(generateStructured.mock.calls[1]?.[0]).toMatchObject({
      modelProfile: 'strength',
      attempt: 2,
      validationIssues: expect.arrayContaining([
        expect.objectContaining({
          path: 'sets.0.weight',
          code: 'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED',
        }),
        expect.objectContaining({
          path: 'totalTonnage',
          code: 'VOLUME_INCREASE_LIMIT_EXCEEDED',
        }),
      ]),
    });
  });

  it('rejects Strength after three guardrail-invalid outputs', async () => {
    const generateStructured = vi.fn(async () =>
      response(invalidStrengthOutput),
    );
    const client = { generateStructured } as StructuredModelClient;

    await expect(
      runStructuredSubagent({
        client,
        definition: createStrengthAgentDefinition(strengthContext),
        context: strengthContext,
      }),
    ).rejects.toMatchObject({
      code: STRUCTURED_SUBAGENT_REJECTED_CODE,
      agentName: 'strength-strategy-agent',
      attempts: 3,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED' }),
      ]),
    });
    expect(generateStructured).toHaveBeenCalledTimes(3);
  });
});
