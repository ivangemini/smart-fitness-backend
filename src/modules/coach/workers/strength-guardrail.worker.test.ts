import { describe, expect, it } from 'vitest';

import { validateStrengthProposal } from './strength-guardrail.worker.js';

describe('strength guardrail worker', () => {
  it('accepts a proposal inside configured limits', () => {
    const result = validateStrengthProposal(
      1000,
      [
        { exerciseId: 'bench-press', weight: 80, reps: 6, targetRpe: 8 },
        { exerciseId: 'bench-press', weight: 80, reps: 6, targetRpe: 8 },
      ],
      {
        maxVolumeIncreasePercent: 15,
        maxSetsPerExercise: 4,
        minTargetRpe: 6,
        maxTargetRpe: 10,
        forbiddenExerciseIds: [],
      },
    );

    expect(result.status).toBe('valid');
    expect(result.issues).toEqual([]);
  });

  it('requests modification when volume, set count or RPE exceeds policy', () => {
    const result = validateStrengthProposal(
      500,
      [
        { exerciseId: 'bench-press', weight: 100, reps: 5, targetRpe: 11 },
        { exerciseId: 'bench-press', weight: 100, reps: 5, targetRpe: 9 },
        { exerciseId: 'bench-press', weight: 100, reps: 5, targetRpe: 9 },
      ],
      {
        maxVolumeIncreasePercent: 15,
        maxSetsPerExercise: 2,
        minTargetRpe: 6,
        maxTargetRpe: 10,
        forbiddenExerciseIds: [],
      },
    );

    expect(result.status).toBe('modify');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'TARGET_RPE_OUT_OF_RANGE',
        'EXERCISE_SET_LIMIT_EXCEEDED',
        'VOLUME_INCREASE_LIMIT_EXCEEDED',
      ]),
    );
  });

  it('hard-blocks a forbidden exercise', () => {
    const result = validateStrengthProposal(
      1000,
      [{ exerciseId: 'barbell-squat', weight: 100, reps: 5, targetRpe: 8 }],
      {
        maxVolumeIncreasePercent: 100,
        maxSetsPerExercise: 5,
        minTargetRpe: 6,
        maxTargetRpe: 10,
        forbiddenExerciseIds: ['barbell-squat'],
      },
    );

    expect(result.status).toBe('blocked');
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'FORBIDDEN_EXERCISE',
        severity: 'hard_block',
      }),
    );
  });
});
