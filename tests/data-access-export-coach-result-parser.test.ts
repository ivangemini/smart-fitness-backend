import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { parseCoachExportOutcome } from '../src/repositories/data-access-export-coach-result-parser.js';

const totals = (calories = 2_000) => ({
  calories,
  protein: 150,
  carbs: 220,
  fats: 60,
});

const strengthMetrics = () => ({
  completedSets: 3,
  totalReps: 24,
  totalTonnage: 2_400,
  averageActualRpe: 8,
  byExercise: [{ exerciseId: 'private-exercise-id' }],
});

const nutritionMetrics = () => ({
  dataCompleteness: {
    trackedDays: 7,
    missingDays: 0,
    coveragePercent: 100,
    status: 'complete',
  },
  averages: {
    perCalendarDay: totals(),
    perTrackedDay: totals(),
  },
  targetComparison: { targetId: 'private-target-id' },
  proteinPerKg: { weightId: 'private-weight-id' },
  days: [{ entryId: 'private-entry-id' }],
});

const energyMetrics = () => ({
  bmrCalories: 1_700,
  tdeeCalories: 2_500,
  goalAdjustedCalories: 2_200,
  appliedDailyEnergyDeltaKcal: -300,
  deltaWasClamped: false,
  permissibleCalories: { min: 2_100, max: 2_300 },
  proteinGrams: { min: 130, max: 180 },
  fatGrams: { min: 50, max: 80 },
  inputs: { ageYears: 20, calculationSex: 'male' },
});

const safetyReadiness = (status = 'modify') => ({
  status,
  latestCheckInAt: '2026-08-05T10:00:00.000Z',
  latestCheckInAgeHours: 2,
  signalCount: 5,
  recommendedLoadMultiplier: status === 'blocked' ? 0 : 0.85,
  restrictions: [
    {
      limitationId: 'private-limitation-id',
      bodyRegion: 'shoulder',
      side: 'left',
      severity: 'moderate',
      action: status === 'blocked' ? 'pause_training' : 'reduce_load',
      movementPatterns: ['overhead_press'],
      maximumLoadMultiplier: status === 'blocked' ? 0 : 0.8,
    },
  ],
  issues: [
    {
      code: 'LIMITATION_LOAD_REDUCTION_REQUIRED',
      severity: status === 'blocked' ? 'hard_block' : 'modify',
      path: 'limitations.private-limitation-id',
      message: 'Reduce the affected load.',
      actual: 'private-actual',
    },
  ],
  requiresExplicitConfirmation: true,
  approvedForAutomaticApply: false,
});

const baseInput = {
  status: 'completed' as const,
  error: null,
};

describe('data access export Coach result parser', () => {
  it('parses the three Strength request types', () => {
    const review = parseCoachExportOutcome({
      ...baseInput,
      domain: 'strength',
      requestType: 'session_review',
      result: {
        kind: 'strength-session-review',
        primarySessionId: 'private-session-id',
        metrics: strengthMetrics(),
      },
    });
    expect(review).toMatchObject({
      resultKind: 'strength-session-review',
      summaryStatus: 'completed',
      strengthMetrics: { completedSets: 3, totalTonnage: 2_400 },
    });

    const nextWorkout = parseCoachExportOutcome({
      ...baseInput,
      domain: 'strength',
      requestType: 'next_workout_proposal',
      result: {
        kind: 'strength-next-workout-proposal',
        metrics: strengthMetrics(),
        proposal: {
          sourceSessionId: 'private-session-id',
          summary: 'One set increased.',
          sets: [
            {
              sourceSetId: 'private-set-id',
              exerciseId: 'private-exercise-id',
              exerciseName: 'Bench Press',
              weight: 82.5,
              reps: 8,
              targetRpe: 8,
              adjustment: 'increase',
              adjustmentPercent: 2.5,
            },
          ],
        },
        guardrail: {
          status: 'valid',
          proposedTonnage: 660,
          volumeChangePercent: 2.5,
          issues: [],
        },
      },
    });
    expect(nextWorkout.strengthProposal).toMatchObject({
      proposalType: 'next_workout',
      sets: [{ exerciseName: 'Bench Press', weight: 82.5 }],
    });

    const strategy = parseCoachExportOutcome({
      ...baseInput,
      domain: 'strength',
      requestType: 'strength_strategy_proposal',
      result: {
        kind: 'strength-strategy-proposal',
        metrics: strengthMetrics(),
        proposal: {
          schemaVersion: 'strength-strategy-v1',
          sourceSessionId: '10000000-0000-4000-8000-000000000001',
          strategy: 'progress',
          sets: [
            {
              sourceSetId: '10000000-0000-4000-8000-000000000002',
              exerciseId: 'private-exercise-id',
              exerciseName: 'Bench Press',
              weight: 82.5,
              reps: 8,
              targetRpe: 8,
              adjustment: 'increase',
              rationaleCode: 'low_recorded_rpe',
            },
          ],
          rationaleCodes: ['rpe_guided_progression'],
          caveatCodes: ['requires_confirmation'],
          dataQuality: 'sufficient',
          confidence: 0.9,
          userSummary: 'Progress one set conservatively.',
        },
        guardrail: {
          status: 'valid',
          proposedTonnage: 660,
          volumeChangePercent: 2.5,
        },
        requiresConfirmation: true,
        applied: false,
      },
    });
    expect(strategy).toMatchObject({
      resultKind: 'strength-strategy-proposal',
      requiresConfirmation: true,
      applied: false,
      strengthProposal: { strategy: 'progress', confidence: 0.9 },
    });
  });

  it('parses the three Nutrition request types', () => {
    const review = parseCoachExportOutcome({
      ...baseInput,
      domain: 'nutrition',
      requestType: 'nutrition_review',
      result: {
        kind: 'nutrition-review',
        metrics: nutritionMetrics(),
        targetAvailable: true,
        latestWeightAvailable: true,
        agentReadiness: { status: 'ready' },
        energyMetrics: energyMetrics(),
      },
    });
    expect(review).toMatchObject({
      summaryStatus: 'ready',
      nutritionMetrics: { trackedDays: 7, coveragePercent: 100 },
      nutritionEnergy: { tdeeCalories: 2_500 },
    });

    const target = parseCoachExportOutcome({
      ...baseInput,
      domain: 'nutrition',
      requestType: 'nutrition_target_proposal',
      result: {
        kind: 'nutrition-target-proposal',
        metrics: nutritionMetrics(),
        agentReadiness: { status: 'ready' },
        energyMetrics: energyMetrics(),
        proposal: {
          currentTargets: totals(),
          proposedTargets: totals(2_000),
          changes: totals(0),
          changed: false,
          reason: 'already_consistent',
        },
        guardrail: { status: 'valid' },
        requiresConfirmation: true,
        applied: false,
      },
    });
    expect(target.nutritionProposal).toMatchObject({
      proposalType: 'target_reconciliation',
      changed: false,
      reasonCode: 'already_consistent',
    });

    const strategy = parseCoachExportOutcome({
      ...baseInput,
      domain: 'nutrition',
      requestType: 'nutrition_strategy_proposal',
      result: {
        kind: 'nutrition-strategy-proposal',
        metrics: nutritionMetrics(),
        agentReadiness: { status: 'ready' },
        energyMetrics: energyMetrics(),
        proposal: {
          schemaVersion: 'nutrition-strategy-v1',
          strategy: 'reduce',
          calorieTarget: 2_200,
          macros: { protein: 160, carbs: 230, fats: 60 },
          adjustmentCadenceDays: 14,
          rationaleCodes: ['goal_energy_delta'],
          caveatCodes: ['target_requires_confirmation'],
          dataQuality: 'strong',
          confidence: 0.85,
          userSummary: 'Use a moderate deficit.',
        },
        guardrail: { status: 'valid' },
        requiresConfirmation: true,
        applied: false,
      },
    });
    expect(strategy.nutritionProposal).toMatchObject({
      proposalType: 'strategy',
      strategy: 'reduce',
      proposedTargets: { calories: 2_200, protein: 160 },
    });
  });

  it('parses Safety and both Combined request types', () => {
    const safety = parseCoachExportOutcome({
      ...baseInput,
      domain: 'safety_recovery',
      requestType: 'safety_recovery_review',
      result: {
        kind: 'safety-recovery-review',
        readiness: safetyReadiness(),
      },
    });
    expect(safety.safety).toMatchObject({
      status: 'modify',
      recommendedLoadMultiplier: 0.85,
      restrictions: [{ bodyRegion: 'shoulder', action: 'reduce_load' }],
    });

    const combined = parseCoachExportOutcome({
      ...baseInput,
      domain: 'combined',
      requestType: 'combined_review',
      result: {
        kind: 'combined-coach-review',
        childRunIds: { strength: 'private-child-id' },
        review: {
          status: 'modify',
          strength: { runId: 'private-run-id', status: 'ready' },
          nutrition: { runId: 'private-run-id', status: 'ready' },
          safety: {
            runId: 'private-run-id',
            status: 'modify',
            recommendedLoadMultiplier: 0.85,
          },
          issues: [],
          automaticApplication: false,
        },
      },
    });
    expect(combined.combined).toMatchObject({
      reviewType: 'review',
      status: 'modify',
      strengthRequiresSafetyAdjustment: true,
    });

    const combinedProposal = parseCoachExportOutcome({
      ...baseInput,
      domain: 'combined',
      requestType: 'combined_proposal_review',
      result: {
        kind: 'combined-coach-proposal-review',
        childRunIds: { strength: 'private-child-id' },
        review: {
          status: 'ready',
          strength: { runId: 'private-run-id', status: 'ready' },
          nutrition: {
            runId: 'private-run-id',
            status: 'ready',
            changed: true,
          },
          safety: { runId: 'private-run-id', status: 'ready' },
          effectiveStrength: {
            sourceSessionId: 'private-session-id',
            effectiveTonnage: 2_000,
            sets: [{ sourceSetId: 'private-set-id' }],
          },
          maximumStrengthLoadMultiplier: 1,
          strengthRequiresSafetyAdjustment: false,
          pendingActions: ['review_strength_proposal'],
          issues: [],
          requiresExplicitConfirmation: true,
          automaticApplication: false,
        },
      },
    });
    expect(combinedProposal.combined).toMatchObject({
      reviewType: 'proposal',
      status: 'ready',
      effectiveStrengthSetCount: 1,
      nutritionChanged: true,
    });
  });

  it('parses rejected and failed history without raw errors', () => {
    const rejected = parseCoachExportOutcome({
      domain: 'safety_recovery',
      requestType: 'safety_recovery_review',
      status: 'rejected',
      error: null,
      result: {
        kind: 'safety-recovery-run-rejected',
        reason: 'safety_recovery_hard_block',
        readiness: safetyReadiness('blocked'),
      },
    });
    expect(rejected).toMatchObject({
      summaryStatus: 'blocked',
      reasonCode: 'safety_recovery_hard_block',
    });

    const failed = parseCoachExportOutcome({
      domain: 'nutrition',
      requestType: 'nutrition_review',
      status: 'failed',
      result: null,
      error: {
        code: 'COACH_PROVIDER_FAILED',
        message: 'private provider diagnostic',
        details: { apiKey: 'private-secret' },
      },
    });
    expect(failed).toMatchObject({
      summaryStatus: 'failed',
      errorCode: 'COACH_PROVIDER_FAILED',
    });
    expect(JSON.stringify(failed)).not.toContain('private provider diagnostic');
    expect(JSON.stringify(failed)).not.toContain('private-secret');
  });

  it('fails closed on domain, kind, and terminal-status mismatches', () => {
    expect(() =>
      parseCoachExportOutcome({
        domain: 'nutrition',
        requestType: 'session_review',
        status: 'completed',
        error: null,
        result: { kind: 'strength-session-review', metrics: strengthMetrics() },
      }),
    ).toThrow(ValidationRepositoryError);

    expect(() =>
      parseCoachExportOutcome({
        domain: 'strength',
        requestType: 'session_review',
        status: 'completed',
        error: null,
        result: { kind: 'unknown-result', metrics: strengthMetrics() },
      }),
    ).toThrow(ValidationRepositoryError);
  });

  it('never serializes internal source identifiers', () => {
    const outcome = parseCoachExportOutcome({
      ...baseInput,
      domain: 'strength',
      requestType: 'next_workout_proposal',
      result: {
        kind: 'strength-next-workout-proposal',
        primarySessionId: 'private-session-id',
        metrics: strengthMetrics(),
        proposal: {
          sourceSessionId: 'private-session-id',
          summary: 'Maintain the set.',
          sets: [
            {
              sourceSetId: 'private-set-id',
              exerciseId: 'private-exercise-id',
              exerciseName: 'Bench Press',
              weight: 80,
              reps: 8,
              targetRpe: 8,
              adjustment: 'maintain',
              adjustmentPercent: 0,
            },
          ],
        },
        guardrail: {
          status: 'valid',
          proposedTonnage: 640,
          volumeChangePercent: 0,
          issues: [{ path: 'private-path', actual: 'private-value' }],
        },
      },
    });
    const serialized = JSON.stringify(outcome);
    for (const forbidden of [
      'private-session-id',
      'private-set-id',
      'private-exercise-id',
      'private-target-id',
      'private-weight-id',
      'private-entry-id',
      'private-path',
      'private-value',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
