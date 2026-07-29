import { describe, expect, it } from 'vitest';

import type {
  StrengthAgentContext,
  StrengthAgentOutput,
} from '../../modules/coach/agents/index.js';
import {
  buildStrengthAppliedChangeSummary,
  strengthAppliedChangeSummarySchema,
} from './strength-applied-change-summary.js';

const context: StrengthAgentContext = {
  schemaVersion: 1,
  sourceSession: {
    id: '11111111-1111-4111-8111-111111111111',
    revision: 7,
    workoutTitle: 'Upper body',
    finishedAt: '2026-07-29T12:00:00.000Z',
    durationMinutes: 60,
    sets: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        weight: 80,
        reps: 8,
        actualRpe: 9,
      },
    ],
  },
  deterministicMetrics: {
    previousTonnage: 640,
    completedSets: 1,
    totalReps: 8,
    averageActualRpe: 9,
    byExercise: [
      {
        exerciseId: 'bench-press',
        completedSets: 1,
        totalReps: 8,
        tonnage: 640,
        maxEstimatedOneRepMax: 101.3,
        averageActualRpe: 9,
      },
    ],
  },
  policy: {
    allowedExerciseIds: ['bench-press'],
    maximumVolumeIncreasePercent: 10,
    maximumWeightIncreasePercent: 5,
    maximumWeightDecreasePercent: 20,
    maximumRepsDelta: 2,
    minimumTargetRpe: 6,
    maximumTargetRpe: 9,
  },
};

const proposal: StrengthAgentOutput = {
  schemaVersion: 'strength-strategy-v1',
  sourceSessionId: context.sourceSession.id,
  strategy: 'maintain',
  sets: [
    {
      sourceSetId: context.sourceSession.sets[0]!.id,
      exerciseId: 'bench-press',
      exerciseName: 'Bench Press',
      weight: 80,
      reps: 8,
      targetRpe: 8.5,
      adjustment: 'maintain',
      rationaleCode: 'high_recorded_rpe',
    },
  ],
  rationaleCodes: ['rpe_guided_progression'],
  caveatCodes: ['requires_confirmation'],
  dataQuality: 'sufficient',
  confidence: 0.8,
  userSummary: 'Provider free text is intentionally excluded from the summary.',
};

describe('Strength applied change summary', () => {
  it('builds a strict bounded before-after summary without raw identifiers or free text', () => {
    const summary = buildStrengthAppliedChangeSummary({ context, proposal });

    expect(summary).toEqual({
      schemaVersion: 1,
      kind: 'strength_template',
      strategy: 'maintain',
      sourceSessionRevision: 7,
      sets: [
        {
          exerciseName: 'Bench Press',
          before: { weight: 80, reps: 8, actualRpe: 9 },
          after: { weight: 80, reps: 8, targetRpe: 8.5 },
          adjustment: 'maintain',
          rationaleCode: 'high_recorded_rpe',
        },
      ],
      rationaleCodes: ['rpe_guided_progression'],
      caveatCodes: ['requires_confirmation'],
      policyReferences: [
        'strength-strategy-v1',
        'strength-strategy-guardrail-v1',
      ],
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain(context.sourceSession.id);
    expect(serialized).not.toContain(context.sourceSession.sets[0]!.id);
    expect(serialized).not.toContain('Provider free text');
  });

  it('uses an explicit recovered source revision when available', () => {
    expect(
      buildStrengthAppliedChangeSummary({
        context: {
          ...context,
          sourceSession: { ...context.sourceSession, revision: undefined },
        },
        proposal,
        sourceSessionRevision: 11,
      }).sourceSessionRevision,
    ).toBe(11);
  });

  it('fails closed when proposal sets cannot be matched to the immutable source', () => {
    expect(() =>
      buildStrengthAppliedChangeSummary({
        context,
        proposal: {
          ...proposal,
          sets: [
            {
              ...proposal.sets[0]!,
              sourceSetId: '33333333-3333-4333-8333-333333333333',
            },
          ],
        },
      }),
    ).toThrow('source set is unavailable');
  });

  it('rejects unsupported contract values', () => {
    const summary = buildStrengthAppliedChangeSummary({ context, proposal });
    expect(() =>
      strengthAppliedChangeSummarySchema.parse({
        ...summary,
        sets: [
          {
            ...summary.sets[0],
            rationaleCode: 'provider_free_text',
          },
        ],
      }),
    ).toThrow();
  });
});
