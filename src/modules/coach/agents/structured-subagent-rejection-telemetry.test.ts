import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import { toNutritionCoachRunError } from '../../../services/coach/nutrition-coach-orchestrator-support.js';
import {
  runStructuredSubagent,
  StructuredSubagentRejectedError,
} from './run-structured-subagent.js';
import type { StructuredModelClient } from './structured-model-client.js';

const outputSchema = z
  .object({
    status: z.literal('ready'),
    value: z.number().int().positive(),
  })
  .strict();

describe('structured rejection telemetry', () => {
  it('retains cumulative provider telemetry after bounded validation failure', async () => {
    const generateStructured = vi.fn(async () => ({
      provider: 'fixture-provider',
      model: 'fixture-model',
      output: { status: 'ready', value: 'invalid' },
      latencyMs: 7,
      usage: { inputTokens: 11, outputTokens: 3 },
    }));
    const client = { generateStructured } as StructuredModelClient;

    let rejected: StructuredSubagentRejectedError | null = null;
    try {
      await runStructuredSubagent({
        client,
        definition: {
          name: 'telemetry-agent',
          schemaVersion: 'telemetry-v1',
          promptVersion: 'telemetry-prompt-v1',
          systemPrompt: 'Return structured output.',
          outputSchema,
          maxAttempts: 3,
        },
        context: {},
      });
    } catch (error) {
      if (error instanceof StructuredSubagentRejectedError) {
        rejected = error;
      } else {
        throw error;
      }
    }

    expect(rejected).toMatchObject({
      agentName: 'telemetry-agent',
      attempts: 3,
      provider: 'fixture-provider',
      model: 'fixture-model',
      latencyMs: 21,
      usage: { inputTokens: 33, outputTokens: 9 },
      issues: [
        expect.objectContaining({ path: 'value', code: 'invalid_type' }),
      ],
    });
    expect(generateStructured).toHaveBeenCalledTimes(3);
  });

  it('serializes rejection telemetry into persisted Nutrition agent error details', () => {
    const error = new StructuredSubagentRejectedError({
      agentName: 'nutrition-strategy-agent',
      attempts: 3,
      issues: [
        {
          path: 'calorieTarget',
          code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
          message: 'Calories are outside the deterministic range.',
        },
      ],
      provider: 'openai-compatible',
      model: 'staging-model',
      latencyMs: 420,
      usage: { inputTokens: 900, outputTokens: 240 },
    });

    expect(toNutritionCoachRunError(error)).toEqual({
      code: 'COACH_STRUCTURED_OUTPUT_INVALID',
      message: 'nutrition-strategy-agent returned invalid structured output',
      details: {
        agentName: 'nutrition-strategy-agent',
        attempts: 3,
        issues: error.issues,
        provider: 'openai-compatible',
        model: 'staging-model',
        latencyMs: 420,
        usage: { inputTokens: 900, outputTokens: 240 },
      },
    });
  });
});
