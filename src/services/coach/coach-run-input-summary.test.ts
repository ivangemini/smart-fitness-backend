import { describe, expect, it, vi } from 'vitest';

import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildCoachRunInputSummary,
  summarizeNutritionInputs,
  summarizeSafetyRecoveryInputs,
  summarizeStrengthInputs,
} from './coach-run-input-summary.js';

const asRun = (input: {
  id: string;
  domain: 'nutrition' | 'strength' | 'safety_recovery' | 'combined';
  contextSnapshot?: Record<string, unknown> | null;
  result?: Record<string, unknown> | null;
}): CoachRunWithAgents =>
  ({
    run: {
      id: input.id,
      domain: input.domain,
      contextSnapshot: input.contextSnapshot ?? null,
      result: input.result ?? null,
    },
    agents: [],
  }) as unknown as CoachRunWithAgents;

describe('Coach run input summary', () => {
  it('summarizes Nutrition coverage without values, names, IDs, or dates', () => {
    const summary = summarizeNutritionInputs({
      schemaVersion: 2,
      userId: 'private-user',
      period: { lookbackDays: 14 },
      fitnessProfile: { id: 'profile-id', heightCm: 175, goal: 'lose_weight' },
      target: { id: 'target-id', calories: 2200 },
      latestWeight: { value: 69.5, measuredAt: '2026-07-29T00:00:00.000Z' },
      weightHistory: [
        { value: 69.5, measuredAt: '2026-07-29T00:00:00.000Z' },
        { value: 70, measuredAt: '2026-07-20T00:00:00.000Z' },
      ],
      entries: [
        {
          id: 'food-1',
          name: 'Private food',
          date: '2026-07-28',
          calories: 500,
        },
        {
          id: 'food-2',
          name: 'Another food',
          date: '2026-07-28',
          calories: 400,
        },
        { id: 'food-3', name: 'Third food', date: '2026-07-29', calories: 300 },
      ],
    });

    expect(summary).toEqual({
      domain: 'nutrition',
      available: true,
      lookbackDays: 14,
      foodEntryCount: 3,
      loggedDayCount: 2,
      weightEntryCount: 2,
      hasLatestWeight: true,
      hasActiveTarget: true,
      hasFitnessProfile: true,
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('Private food');
    expect(serialized).not.toContain('69.5');
    expect(serialized).not.toContain('profile-id');
    expect(serialized).not.toContain('2026-07');
  });

  it('summarizes Strength history and RPE coverage without exercise or session data', () => {
    const summary = summarizeStrengthInputs({
      schemaVersion: 1,
      requestedSessionId: 'private-session',
      latestWeight: { value: 70 },
      history: {
        requestedLimit: 8,
        sessionCount: 2,
        completedSetCount: 3,
        distinctExerciseCount: 2,
      },
      sessions: [
        {
          id: 'private-session',
          workoutTitle: 'Private workout',
          sets: [
            { exerciseName: 'Bench press', completed: true, actualRpe: 8 },
            { exerciseName: 'Row', completed: true, actualRpe: null },
          ],
        },
        {
          id: 'other-session',
          sets: [{ exerciseName: 'Squat', completed: true, actualRpe: 9.5 }],
        },
      ],
    });

    expect(summary).toEqual({
      domain: 'strength',
      available: true,
      requestedSpecificSession: true,
      requestedHistoryLimit: 8,
      sessionCount: 2,
      completedSetCount: 3,
      distinctExerciseCount: 2,
      setsWithActualRpeCount: 2,
      hasLatestWeight: true,
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('Bench press');
    expect(serialized).not.toContain('private-session');
    expect(serialized).not.toContain('9.5');
  });

  it('summarizes Safety coverage without limitation regions, movement patterns, or notes', () => {
    const summary = summarizeSafetyRecoveryInputs({
      schemaVersion: 1,
      period: { lookbackDays: 14 },
      summary: {
        activeLimitationCount: 2,
        pauseTrainingCount: 1,
        avoidMovementCount: 0,
        reduceLoadCount: 1,
        recoveryCheckInCount: 3,
      },
      limitations: [
        {
          bodyRegion: 'private-region',
          movementPatterns: ['private-pattern'],
          notesPresent: true,
        },
        { bodyRegion: 'other-region', notesPresent: false },
      ],
      recoveryCheckIns: [
        { readiness: 3, notesPresent: true },
        { fatigue: 4, notesPresent: false },
        { stress: 5, notesPresent: true },
      ],
    });

    expect(summary).toEqual({
      domain: 'safety_recovery',
      available: true,
      lookbackDays: 14,
      activeLimitationCount: 2,
      pauseTrainingCount: 1,
      avoidMovementCount: 0,
      reduceLoadCount: 1,
      recoveryCheckInCount: 3,
      limitationNotesPresentCount: 1,
      checkInNotesPresentCount: 2,
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('private-region');
    expect(serialized).not.toContain('private-pattern');
    expect(serialized).not.toContain('readiness');
  });

  it('loads each owned Combined child once and returns a fixed domain order', async () => {
    const children = new Map<string, CoachRunWithAgents>([
      [
        'strength-child',
        asRun({
          id: 'strength-child',
          domain: 'strength',
          contextSnapshot: {
            schemaVersion: 1,
            requestedSessionId: null,
            history: {
              requestedLimit: 8,
              sessionCount: 1,
              completedSetCount: 2,
              distinctExerciseCount: 1,
            },
            latestWeight: null,
            sessions: [{ sets: [{ completed: true, actualRpe: 8 }] }],
          },
        }),
      ],
      [
        'nutrition-child',
        asRun({
          id: 'nutrition-child',
          domain: 'nutrition',
          contextSnapshot: {
            schemaVersion: 2,
            period: { lookbackDays: 14 },
            entries: [],
            weightHistory: [],
            latestWeight: null,
            target: null,
            fitnessProfile: null,
          },
        }),
      ],
      [
        'safety-child',
        asRun({
          id: 'safety-child',
          domain: 'safety_recovery',
          contextSnapshot: {
            schemaVersion: 1,
            period: { lookbackDays: 7 },
            summary: {
              activeLimitationCount: 0,
              pauseTrainingCount: 0,
              avoidMovementCount: 0,
              reduceLoadCount: 0,
              recoveryCheckInCount: 1,
            },
            limitations: [],
            recoveryCheckIns: [],
          },
        }),
      ],
    ]);
    const getWithAgents = vi.fn(async (id: string, userId: string) => {
      expect(userId).toBe('user-1');
      return children.get(id) ?? null;
    });
    const repositories = {
      coachRuns: { getWithAgents },
    } as unknown as RepositoryLayer;
    const combined = asRun({
      id: 'combined-run',
      domain: 'combined',
      result: {
        childRunIds: {
          strength: 'strength-child',
          nutrition: 'nutrition-child',
          safety: 'safety-child',
        },
      },
    });

    const summary = await buildCoachRunInputSummary({
      repositories,
      userId: 'user-1',
      runWithAgents: combined,
    });

    expect(getWithAgents).toHaveBeenCalledTimes(3);
    expect(summary.sources.map((source) => source.domain)).toEqual([
      'strength',
      'nutrition',
      'safety_recovery',
    ]);
    expect(JSON.stringify(summary)).not.toContain('child');
    expect(JSON.stringify(summary)).not.toContain('user-1');
  });

  it('fails closed to unavailable coverage for malformed contexts', () => {
    expect(summarizeNutritionInputs({ schemaVersion: 99 })).toMatchObject({
      domain: 'nutrition',
      available: false,
    });
    expect(summarizeStrengthInputs(null)).toMatchObject({
      domain: 'strength',
      available: false,
    });
    expect(summarizeSafetyRecoveryInputs([])).toMatchObject({
      domain: 'safety_recovery',
      available: false,
    });
  });
});
