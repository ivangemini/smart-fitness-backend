import { describe, expect, it } from 'vitest';

import {
  QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  coachQuestionRouterOutputSchema,
} from './question-router.contract.js';

const supported = {
  schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  intent: 'strength_progress' as const,
  scopes: ['strength'] as const,
  exerciseQuery: 'Pull-up',
  labMarkerId: null,
  unsupportedReason: null,
  rationaleCodes: ['strength_only', 'exercise_named'] as const,
};

describe('coachQuestionRouterOutputSchema', () => {
  it('accepts a minimal supported route', () => {
    expect(coachQuestionRouterOutputSchema.parse(supported)).toEqual(supported);
  });

  it('accepts the dedicated goal-progress route only with goal scope', () => {
    expect(
      coachQuestionRouterOutputSchema.parse({
        ...supported,
        intent: 'goal_progress',
        scopes: ['goal'],
        exerciseQuery: null,
        rationaleCodes: ['goal_only'],
      }),
    ).toMatchObject({
      intent: 'goal_progress',
      scopes: ['goal'],
      exerciseQuery: null,
    });
  });

  it('rejects goal-progress routes broadened with another scope', () => {
    expect(
      coachQuestionRouterOutputSchema.safeParse({
        ...supported,
        intent: 'goal_progress',
        scopes: ['goal', 'nutrition'],
        exerciseQuery: null,
        rationaleCodes: ['cross_domain'],
      }).success,
    ).toBe(false);
  });

  it('accepts a bounded Labs marker-history route', () => {
    expect(
      coachQuestionRouterOutputSchema.parse({
        ...supported,
        intent: 'labs_marker_history',
        scopes: ['labs'],
        exerciseQuery: null,
        labMarkerId: 'ferritin',
        rationaleCodes: ['labs_only', 'lab_marker_named'],
      }),
    ).toMatchObject({
      intent: 'labs_marker_history',
      scopes: ['labs'],
      labMarkerId: 'ferritin',
    });
  });

  it('rejects marker-history routes without a canonical marker id', () => {
    expect(
      coachQuestionRouterOutputSchema.safeParse({
        ...supported,
        intent: 'labs_marker_history',
        scopes: ['labs'],
        exerciseQuery: null,
        labMarkerId: null,
        rationaleCodes: ['labs_only'],
      }).success,
    ).toBe(false);
  });

  it('rejects duplicate scopes', () => {
    expect(
      coachQuestionRouterOutputSchema.safeParse({
        ...supported,
        scopes: ['strength', 'strength'],
      }).success,
    ).toBe(false);
  });

  it('requires unsupported questions to request no user-data scopes', () => {
    const result = coachQuestionRouterOutputSchema.safeParse({
      ...supported,
      intent: 'unsupported',
      scopes: ['strength'],
      exerciseQuery: null,
      labMarkerId: null,
      unsupportedReason: 'outside_coach_scope',
      rationaleCodes: ['outside_supported_scope'],
    });
    expect(result.success).toBe(false);
  });

  it('requires a typed unsupported reason when no safe route exists', () => {
    expect(
      coachQuestionRouterOutputSchema.parse({
        ...supported,
        intent: 'unsupported',
        scopes: [],
        exerciseQuery: null,
        labMarkerId: null,
        unsupportedReason: 'body_metrics_context_not_available',
        rationaleCodes: ['body_metrics_required'],
      }),
    ).toMatchObject({
      intent: 'unsupported',
      scopes: [],
      unsupportedReason: 'body_metrics_context_not_available',
    });
  });

  it('rejects unsupportedReason on a supported route', () => {
    expect(
      coachQuestionRouterOutputSchema.safeParse({
        ...supported,
        unsupportedReason: 'outside_coach_scope',
      }).success,
    ).toBe(false);
  });
});
