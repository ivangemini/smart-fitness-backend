import { describe, expect, it } from 'vitest';

import { buildGoalQuestionEvidence } from './question-goal-evidence.js';

describe('buildGoalQuestionEvidence', () => {
  it('returns only bounded profile, weight-trend, and unique active-day facts', async () => {
    const userIds: string[] = [];
    const evidence = await buildGoalQuestionEvidence(
      {
        profileAndWeight: {
          getFitnessProfile: async (userId: string) => {
            userIds.push(userId);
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
            userIds.push(userId);
            return [
              {
                value: 70,
                unit: 'kg',
                measuredAt: new Date('2026-08-01T08:00:00.000Z'),
              },
              {
                value: 71.2,
                unit: 'kg',
                measuredAt: new Date('2026-08-19T08:00:00.000Z'),
              },
            ];
          },
        },
        training: {
          listRecentCompletedSessions: async (userId: string) => {
            userIds.push(userId);
            return [
              {
                id: 's1',
                revision: 1n,
                startedAt: new Date('2026-08-18T08:00:00.000Z'),
                endedAt: new Date('2026-08-18T09:00:00.000Z'),
                durationMinutes: 60,
                notes: null,
                sessionData: null,
              },
              {
                id: 's2',
                revision: 1n,
                startedAt: new Date('2026-08-18T18:00:00.000Z'),
                endedAt: new Date('2026-08-18T19:00:00.000Z'),
                durationMinutes: 60,
                notes: null,
                sessionData: null,
              },
              {
                id: 's3',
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
      },
      'private-user-id',
      new Date('2026-08-19T09:00:00.000Z'),
    );

    expect(userIds).toEqual([
      'private-user-id',
      'private-user-id',
      'private-user-id',
    ]);
    expect(evidence).toMatchObject({
      profile: {
        goal: 'gain_muscle',
        trainingDaysPerWeek: 4,
        targetWeightKg: 75,
        targetWeeklyWeightChangeKg: 0.25,
      },
      weightTrend: {
        sampleCount: 2,
        delta: { value: 1.2, unit: 'kg' },
      },
      training: {
        completedSessionCount: 3,
        activeDayCount: 2,
        targetDaysPerWeek: 4,
        readLimitReached: false,
      },
    });
    expect(JSON.stringify(evidence)).not.toContain('dateOfBirth');
    expect(JSON.stringify(evidence)).not.toContain('activityLevel');
    expect(JSON.stringify(evidence)).not.toContain('notes');
    expect(JSON.stringify(evidence)).not.toContain('sessionData');
  });

  it('keeps mixed-unit weight deltas unknown instead of converting implicitly', async () => {
    const evidence = await buildGoalQuestionEvidence(
      {
        profileAndWeight: {
          getFitnessProfile: async () => null,
          listWeightHistory: async () => [
            {
              value: 70,
              unit: 'kg',
              measuredAt: new Date('2026-08-01T08:00:00.000Z'),
            },
            {
              value: 155,
              unit: 'lb',
              measuredAt: new Date('2026-08-19T08:00:00.000Z'),
            },
          ],
        },
        training: {
          listRecentCompletedSessions: async () => [],
        },
      },
      'user-1',
      new Date('2026-08-19T09:00:00.000Z'),
    );

    expect(evidence.weightTrend.delta).toBeNull();
    expect(evidence.training.targetDaysPerWeek).toBeNull();
  });
});
