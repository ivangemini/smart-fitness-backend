import { describe, expect, it } from 'vitest';

import type { SafetyRecoveryContext } from '../context/safety-recovery-context-builder.js';
import { evaluateSafetyRecoveryReadiness } from './safety-recovery-readiness.worker.js';

const userId = '11111111-1111-4111-8111-111111111111';
const limitationId = '22222222-2222-4222-8222-222222222222';
const checkInId = '33333333-3333-4333-8333-333333333333';

const baseContext = (): SafetyRecoveryContext => ({
  schemaVersion: 1,
  generatedAt: '2026-07-23T12:00:00.000Z',
  userId,
  period: {
    lookbackDays: 14,
    startInclusive: '2026-07-09T12:00:00.000Z',
    endInclusive: '2026-07-23T12:00:00.000Z',
  },
  summary: {
    activeLimitationCount: 0,
    pauseTrainingCount: 0,
    avoidMovementCount: 0,
    reduceLoadCount: 0,
    recoveryCheckInCount: 1,
    latestCheckInAt: '2026-07-23T08:00:00.000Z',
  },
  limitations: [],
  recoveryCheckIns: [
    {
      id: checkInId,
      recordedAt: '2026-07-23T08:00:00.000Z',
      sleepDurationHours: 8,
      sleepQuality: 4,
      fatigue: 2,
      soreness: 1,
      stress: 2,
      painInterference: 0,
      readiness: 4,
      notesPresent: false,
    },
  ],
});

describe('safety recovery readiness worker', () => {
  it('returns ready for a fresh well-covered recovery check-in', () => {
    expect(evaluateSafetyRecoveryReadiness(baseContext())).toEqual({
      policyVersion: 'safety-recovery-readiness-v1',
      status: 'ready',
      latestCheckInAt: '2026-07-23T08:00:00.000Z',
      latestCheckInAgeHours: 4,
      signalCount: 7,
      recommendedLoadMultiplier: 1,
      restrictions: [],
      issues: [],
      requiresExplicitConfirmation: false,
      approvedForAutomaticApply: false,
    });
  });

  it('requires input when the latest check-in is absent or stale', () => {
    const missing = baseContext();
    missing.recoveryCheckIns = [];
    missing.summary.recoveryCheckInCount = 0;
    missing.summary.latestCheckInAt = null;
    expect(evaluateSafetyRecoveryReadiness(missing)).toMatchObject({
      status: 'needs_input',
      latestCheckInAt: null,
      issues: [
        expect.objectContaining({
          code: 'RECOVERY_CHECK_IN_REQUIRED',
          severity: 'input_required',
        }),
      ],
    });

    const stale = baseContext();
    stale.recoveryCheckIns[0] = {
      ...stale.recoveryCheckIns[0]!,
      recordedAt: '2026-07-19T08:00:00.000Z',
    };
    expect(evaluateSafetyRecoveryReadiness(stale)).toMatchObject({
      status: 'needs_input',
      latestCheckInAgeHours: 100,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'RECOVERY_CHECK_IN_STALE' }),
      ]),
    });
  });

  it('blocks only an explicit active pause-training limitation', () => {
    const context = baseContext();
    context.limitations = [
      {
        id: limitationId,
        kind: 'medical_restriction',
        bodyRegion: 'systemic',
        side: 'not_applicable',
        severity: 'severe',
        trainingImpact: 'pause_training',
        movementPatterns: [],
        onsetDate: '2026-07-20',
        updatedAt: '2026-07-23T08:00:00.000Z',
        notesPresent: false,
      },
    ];
    context.summary.activeLimitationCount = 1;
    context.summary.pauseTrainingCount = 1;

    expect(evaluateSafetyRecoveryReadiness(context)).toMatchObject({
      status: 'blocked',
      recommendedLoadMultiplier: 1,
      restrictions: [
        {
          limitationId,
          bodyRegion: 'systemic',
          action: 'pause_training',
          maximumLoadMultiplier: 0,
        },
      ],
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'LIMITATION_TRAINING_PAUSED',
          severity: 'hard_block',
        }),
      ]),
      requiresExplicitConfirmation: true,
      approvedForAutomaticApply: false,
    });
  });

  it('returns movement restrictions without globally blocking training', () => {
    const context = baseContext();
    context.limitations = [
      {
        id: limitationId,
        kind: 'pain',
        bodyRegion: 'shoulder',
        side: 'right',
        severity: 'moderate',
        trainingImpact: 'avoid_movement',
        movementPatterns: ['overhead', 'vertical_push'],
        onsetDate: '2026-07-20',
        updatedAt: '2026-07-23T08:00:00.000Z',
        notesPresent: true,
      },
    ];
    context.summary.activeLimitationCount = 1;
    context.summary.avoidMovementCount = 1;

    expect(evaluateSafetyRecoveryReadiness(context)).toMatchObject({
      status: 'modify',
      recommendedLoadMultiplier: 1,
      restrictions: [
        {
          limitationId,
          action: 'avoid_movement',
          movementPatterns: ['overhead', 'vertical_push'],
          maximumLoadMultiplier: 0,
        },
      ],
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'LIMITATION_MOVEMENT_AVOIDANCE_REQUIRED',
          severity: 'modify',
        }),
      ]),
    });
  });

  it('reduces load deterministically for poor recovery signals', () => {
    const context = baseContext();
    context.recoveryCheckIns[0] = {
      ...context.recoveryCheckIns[0]!,
      sleepDurationHours: 3.5,
      fatigue: 5,
      soreness: 4,
      stress: 4,
      painInterference: 5,
      readiness: 1,
    };

    const result = evaluateSafetyRecoveryReadiness(context);
    expect(result).toMatchObject({
      status: 'modify',
      recommendedLoadMultiplier: 0.5,
      requiresExplicitConfirmation: true,
    });
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'RECOVERY_SLEEP_CRITICAL',
        'RECOVERY_FATIGUE_HIGH',
        'RECOVERY_SORENESS_HIGH',
        'RECOVERY_STRESS_HIGH',
        'RECOVERY_PAIN_INTERFERENCE_HIGH',
        'RECOVERY_READINESS_LOW',
      ]),
    );
  });

  it('uses the stricter load multiplier from recovery and limitations', () => {
    const context = baseContext();
    context.recoveryCheckIns[0] = {
      ...context.recoveryCheckIns[0]!,
      sleepDurationHours: 5.5,
    };
    context.limitations = [
      {
        id: limitationId,
        kind: 'mobility',
        bodyRegion: 'hip',
        side: 'bilateral',
        severity: 'moderate',
        trainingImpact: 'reduce_load',
        movementPatterns: ['squat'],
        onsetDate: null,
        updatedAt: '2026-07-23T08:00:00.000Z',
        notesPresent: false,
      },
    ];
    context.summary.activeLimitationCount = 1;
    context.summary.reduceLoadCount = 1;

    expect(evaluateSafetyRecoveryReadiness(context)).toMatchObject({
      status: 'modify',
      recommendedLoadMultiplier: 0.7,
      restrictions: [
        expect.objectContaining({
          action: 'reduce_load',
          maximumLoadMultiplier: 0.8,
        }),
      ],
    });
  });
});
