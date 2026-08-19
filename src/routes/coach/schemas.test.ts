import { describe, expect, it } from 'vitest';

import {
  askCoachQuestionBodySchema,
  startCombinedCoachRunBodySchema,
} from './schemas.js';

const sessionId = '11111111-1111-4111-8111-111111111111';

describe('Coach question request schema', () => {
  it('accepts one trimmed bounded question and rejects injected context', () => {
    expect(
      askCoachQuestionBodySchema.parse({
        question: '  How is my training going?  ',
      }),
    ).toEqual({ question: 'How is my training going?' });
    expect(() => askCoachQuestionBodySchema.parse({ question: ' ' })).toThrow();
    expect(() =>
      askCoachQuestionBodySchema.parse({ question: 'x'.repeat(601) }),
    ).toThrow();
    expect(() =>
      askCoachQuestionBodySchema.parse({
        question: 'How is my training going?',
        workoutHistory: [{ id: 'raw-session' }],
      }),
    ).toThrow();
  });
});

describe('Combined Coach request schema', () => {
  it('applies the deterministic request type and accepts bounded selectors', () => {
    expect(
      startCombinedCoachRunBodySchema.parse({
        requestedSessionId: sessionId,
        strengthHistoryLimit: '8',
        nutritionLookbackDays: 7,
        safetyLookbackDays: '14',
        idempotencyKey: ' combined-request-1 ',
      }),
    ).toEqual({
      requestType: 'combined_review',
      requestedSessionId: sessionId,
      strengthHistoryLimit: 8,
      nutritionLookbackDays: 7,
      safetyLookbackDays: 14,
      idempotencyKey: 'combined-request-1',
    });
  });

  it('rejects selector values outside their explicit limits', () => {
    expect(() =>
      startCombinedCoachRunBodySchema.parse({ strengthHistoryLimit: 0 }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({ strengthHistoryLimit: 21 }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({ nutritionLookbackDays: 32 }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({ safetyLookbackDays: 0 }),
    ).toThrow();
  });

  it('rejects raw domain records instead of silently stripping them', () => {
    expect(() =>
      startCombinedCoachRunBodySchema.parse({
        requestType: 'combined_review',
        workoutSets: [{ id: 'set-1' }],
      }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({
        foodEntries: [{ id: 'food-1' }],
      }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({
        recoveryCheckIns: [{ id: 'check-in-1' }],
        limitations: [{ id: 'limitation-1' }],
      }),
    ).toThrow();
  });

  it('rejects unsupported request types and oversized idempotency keys', () => {
    expect(() =>
      startCombinedCoachRunBodySchema.parse({ requestType: 'combined_apply' }),
    ).toThrow();
    expect(() =>
      startCombinedCoachRunBodySchema.parse({
        idempotencyKey: 'x'.repeat(201),
      }),
    ).toThrow();
  });
});
