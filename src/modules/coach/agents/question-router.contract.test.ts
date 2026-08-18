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
  unsupportedReason: null,
  rationaleCodes: ['strength_only', 'exercise_named'] as const,
};

describe('coachQuestionRouterOutputSchema', () => {
  it('accepts a minimal supported route', () => {
    expect(coachQuestionRouterOutputSchema.parse(supported)).toEqual(supported);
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
      unsupportedReason: 'labs_context_not_available',
      rationaleCodes: ['labs_required'],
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
