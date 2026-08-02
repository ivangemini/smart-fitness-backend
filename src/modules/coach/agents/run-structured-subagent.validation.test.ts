import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import { runStructuredSubagent } from './run-structured-subagent.js';
import type { StructuredModelClient } from './structured-model-client.js';

const schema = z.object({ calories: z.number().int().positive() }).strict();

describe('structured subagent deterministic validation', () => {
  it('passes deterministic issues into the next bounded repair attempt', async () => {
    const generateStructured = vi
      .fn()
      .mockResolvedValueOnce({
        provider: 'fixture',
        model: 'fixture-model',
        output: { calories: 2_600 },
        latencyMs: 5,
      })
      .mockResolvedValueOnce({
        provider: 'fixture',
        model: 'fixture-model',
        output: { calories: 2_200 },
        latencyMs: 7,
      });
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      context: { permissibleCalories: { min: 2_100, max: 2_300 } },
      definition: {
        name: 'nutrition-agent',
        schemaVersion: 'nutrition-v1',
        promptVersion: 'nutrition-prompt-v1',
        systemPrompt: 'Return a validated nutrition proposal.',
        outputSchema: schema,
        validateOutput: (output) =>
          output.calories >= 2_100 && output.calories <= 2_300
            ? []
            : [
                {
                  path: 'calories',
                  code: 'NUTRITION_CALORIES_OUTSIDE_RANGE',
                  message:
                    'Calories must remain inside the deterministic permissible range.',
                },
              ],
      },
    });

    expect(result).toMatchObject({
      output: { calories: 2_200 },
      attempts: 2,
      latencyMs: 12,
    });
    expect(generateStructured.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        attempt: 2,
        validationIssues: [
          {
            path: 'calories',
            code: 'NUTRITION_CALORIES_OUTSIDE_RANGE',
            message:
              'Calories must remain inside the deterministic permissible range.',
          },
        ],
      }),
    );
  });
});
