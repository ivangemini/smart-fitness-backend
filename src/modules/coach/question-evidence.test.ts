import { describe, expect, it } from 'vitest';

import {
  QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  type CoachQuestionRouterOutput,
} from './agents/question-router.contract.js';
import type { NutritionCoachContext } from './context/nutrition-context-builder.js';
import type { SafetyRecoveryContext } from './context/safety-recovery-context-builder.js';
import type { StrengthCoachContext } from './context/strength-context-builder.js';
import { buildCoachQuestionEvidence } from './question-evidence.js';

const strengthContext: StrengthCoachContext = {
  schemaVersion: 1,
  generatedAt: '2026-08-19T00:00:00.000Z',
  userId: 'private-user-id',
  requestedSessionId: null,
  primarySessionId: 'private-session-id',
  latestWeight: {
    value: 72,
    unit: 'kg',
    measuredAt: '2026-08-18T08:00:00.000Z',
  },
  history: {
    requestedLimit: 8,
    sessionCount: 1,
    completedSetCount: 2,
    distinctExerciseCount: 2,
    earliestStartedAt: '2026-08-18T09:00:00.000Z',
    latestFinishedAt: '2026-08-18T10:00:00.000Z',
  },
  sessions: [
    {
      id: 'private-session-id',
      revision: 9,
      workoutId: 'private-workout-id',
      workoutTitle: 'Upper',
      startedAt: '2026-08-18T09:00:00.000Z',
      finishedAt: '2026-08-18T10:00:00.000Z',
      durationMinutes: 60,
      notes: 'private session note',
      sets: [
        {
          id: 'private-bench-set',
          exerciseId: 'private-bench-id',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: 0,
          weight: 100,
          reps: 5,
          completed: true,
          targetRpe: 8,
          actualRpe: 8.5,
        },
        {
          id: 'private-row-set',
          exerciseId: 'private-row-id',
          exerciseName: 'Barbell Row',
          exerciseOrder: 1,
          setOrder: 0,
          weight: 90,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: 9,
        },
      ],
    },
  ],
};

const nutritionContext: NutritionCoachContext = {
  schemaVersion: 2,
  weightContextVersion: 1,
  generatedAt: '2026-08-19T00:00:00.000Z',
  userId: 'private-user-id',
  period: {
    lookbackDays: 14,
    startDate: '2026-08-05',
    endDate: '2026-08-18',
    startInclusive: '2026-08-05T00:00:00.000Z',
    endExclusive: '2026-08-19T00:00:00.000Z',
  },
  weightPeriod: {
    lookbackDays: 42,
    startInclusive: '2026-07-08T00:00:00.000Z',
    endExclusive: '2026-08-19T00:00:00.000Z',
  },
  fitnessProfile: {
    id: 'private-profile-id',
    revision: 4,
    dateOfBirth: '2007-05-01',
    calculationSex: 'male',
    heightCm: 175,
    goal: 'Build muscle',
    activityLevel: 'moderate',
    trainingExperience: 'intermediate',
    trainingDaysPerWeek: 4,
    targetWeightKg: 78,
    targetWeeklyWeightChangeKg: 0.25,
  },
  target: {
    id: 'private-target-id',
    revision: 3,
    effectiveFrom: '2026-08-01T00:00:00.000Z',
    effectiveTo: null,
    calories: 2400,
    protein: 180,
    carbs: 260,
    fats: 70,
    fiber: 30,
    waterMl: 2500,
  },
  latestWeight: {
    value: 72,
    unit: 'kg',
    measuredAt: '2026-08-18T08:00:00.000Z',
  },
  weightHistory: [
    {
      value: 71,
      unit: 'kg',
      measuredAt: '2026-08-05T08:00:00.000Z',
    },
    {
      value: 72,
      unit: 'kg',
      measuredAt: '2026-08-18T08:00:00.000Z',
    },
  ],
  entries: [
    {
      id: 'private-food-id',
      name: 'Private chicken brand meal',
      brandName: 'Private brand',
      source: 'fatsecret',
      consumedAt: '2026-08-18T18:00:00.000Z',
      date: '2026-08-18',
      mealType: 'dinner',
      quantity: 1,
      unit: 'serving',
      calories: 800,
      protein: 60,
      carbs: 90,
      fats: 22,
    },
  ],
};

const safetyContext: SafetyRecoveryContext = {
  schemaVersion: 1,
  generatedAt: '2026-08-19T00:00:00.000Z',
  userId: 'private-user-id',
  period: {
    lookbackDays: 14,
    startInclusive: '2026-08-05T00:00:00.000Z',
    endInclusive: '2026-08-19T00:00:00.000Z',
  },
  summary: {
    activeLimitationCount: 1,
    pauseTrainingCount: 0,
    avoidMovementCount: 0,
    reduceLoadCount: 1,
    recoveryCheckInCount: 1,
    latestCheckInAt: '2026-08-18T08:00:00.000Z',
  },
  limitations: [
    {
      id: 'private-limitation-id',
      kind: 'pain',
      bodyRegion: 'shoulder',
      side: 'left',
      severity: 'moderate',
      trainingImpact: 'reduce_load',
      movementPatterns: ['horizontal_push'],
      onsetDate: '2026-08-10',
      updatedAt: '2026-08-18T00:00:00.000Z',
      notesPresent: true,
    },
  ],
  recoveryCheckIns: [
    {
      id: 'private-checkin-id',
      recordedAt: '2026-08-18T08:00:00.000Z',
      sleepDurationHours: 7,
      sleepQuality: 3,
      fatigue: 4,
      soreness: 2,
      stress: 3,
      painInterference: 1,
      readiness: 3,
      notesPresent: true,
    },
  ],
};

const route = (
  patch: Partial<CoachQuestionRouterOutput> = {},
): CoachQuestionRouterOutput => ({
  schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  intent: 'strength_progress',
  scopes: ['strength'],
  exerciseQuery: 'Bench Press',
  labMarkerId: null,
  unsupportedReason: null,
  rationaleCodes: ['strength_only', 'exercise_named'],
  ...patch,
});

describe('buildCoachQuestionEvidence', () => {
  it('filters named strength questions before producing model-visible evidence', () => {
    const evidence = buildCoachQuestionEvidence({
      route: route(),
      strengthContext,
    });

    expect(evidence.strength?.exerciseResolution).toEqual({
      query: 'Bench Press',
      matched: true,
      canonicalNames: ['Bench Press'],
    });
    expect(evidence.strength?.sessions[0]?.exercises).toEqual([
      {
        exerciseName: 'Bench Press',
        completedSets: 1,
        totalReps: 5,
        maxWeight: 100,
        maxEstimatedOneRepMax: 116.67,
        averageActualRpe: 8.5,
      },
    ]);
    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain('Barbell Row');
    expect(serialized).not.toContain('private-session-id');
    expect(serialized).not.toContain('private-bench-id');
    expect(serialized).not.toContain('private-bench-set');
    expect(serialized).not.toContain('private session note');
    expect(serialized).not.toContain('private-user-id');
  });

  it('does not broaden an unmatched exercise query to all strength data', () => {
    const evidence = buildCoachQuestionEvidence({
      route: route({ exerciseQuery: 'Unknown exercise' }),
      strengthContext,
    });

    expect(evidence.strength?.exerciseResolution).toMatchObject({
      query: 'Unknown exercise',
      matched: false,
      canonicalNames: [],
    });
    expect(evidence.strength?.sessions[0]?.exercises).toEqual([]);
  });

  it('aggregates nutrition without food identity or sensitive profile fields', () => {
    const evidence = buildCoachQuestionEvidence({
      route: route({
        intent: 'nutrition_pattern',
        scopes: ['nutrition'],
        exerciseQuery: null,
        rationaleCodes: ['nutrition_only'],
      }),
      nutritionContext,
    });

    expect(evidence.nutrition).toMatchObject({
      loggedDayCount: 1,
      totalEntryCount: 1,
      loggedDays: [
        {
          date: '2026-08-18',
          calories: 800,
          protein: 60,
          carbs: 90,
          fats: 22,
          entryCount: 1,
        },
      ],
      weightTrend: { sampleCount: 2, delta: 1 },
    });
    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain('Private chicken brand meal');
    expect(serialized).not.toContain('Private brand');
    expect(serialized).not.toContain('private-food-id');
    expect(serialized).not.toContain('fatsecret');
    expect(serialized).not.toContain('2007-05-01');
    expect(serialized).not.toContain('private-profile-id');
    expect(serialized).not.toContain('private-target-id');
    expect(serialized).not.toContain('private-user-id');
  });

  it('keeps safety structure while dropping storage ids and note presence metadata', () => {
    const evidence = buildCoachQuestionEvidence({
      route: route({
        intent: 'recovery_readiness',
        scopes: ['safety_recovery'],
        exerciseQuery: null,
        rationaleCodes: ['safety_only'],
      }),
      safetyContext,
    });

    expect(evidence.safetyRecovery?.limitations[0]).toEqual({
      kind: 'pain',
      bodyRegion: 'shoulder',
      side: 'left',
      severity: 'moderate',
      trainingImpact: 'reduce_load',
      movementPatterns: ['horizontal_push'],
      onsetDate: '2026-08-10',
    });
    expect(evidence.safetyRecovery?.recentCheckIns[0]).toMatchObject({
      readiness: 3,
      fatigue: 4,
    });
    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain('private-limitation-id');
    expect(serialized).not.toContain('private-checkin-id');
    expect(serialized).not.toContain('notesPresent');
    expect(serialized).not.toContain('private-user-id');
  });

  it('fails closed when a selected scope context is missing', () => {
    expect(() => buildCoachQuestionEvidence({ route: route() })).toThrow(
      'Strength question context is missing',
    );
  });

  it('returns no evidence scopes for an unsupported route', () => {
    expect(
      buildCoachQuestionEvidence({
        route: route({
          intent: 'unsupported',
          scopes: [],
          exerciseQuery: null,
          unsupportedReason: 'labs_context_not_available',
          rationaleCodes: ['labs_required'],
        }),
        strengthContext,
        nutritionContext,
        safetyContext,
      }),
    ).toEqual({ schemaVersion: 1, scopes: [] });
  });
});
