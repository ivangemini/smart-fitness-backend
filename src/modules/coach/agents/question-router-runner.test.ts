import { describe, expect, it } from 'vitest';

import type {
  StructuredModelClient,
  StructuredModelRequest,
} from './structured-model-client.js';
import { routeCoachQuestion } from './question-router-runner.js';
import { QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION } from './question-router.contract.js';

class CapturingClient implements StructuredModelClient {
  requests: StructuredModelRequest[] = [];

  async generateStructured(request: StructuredModelRequest) {
    this.requests.push(request);
    return {
      provider: 'test-provider',
      model: 'test-model',
      latencyMs: 3,
      output: {
        schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
        intent: 'strength_progress',
        scopes: ['strength'],
        exerciseQuery: 'Pull-up',
        labMarkerId: null,
        unsupportedReason: null,
        rationaleCodes: ['strength_only', 'exercise_named'],
      },
    };
  }
}

describe('routeCoachQuestion', () => {
  it('sends only question text and available scopes to the routing model', async () => {
    const client = new CapturingClient();
    const result = await routeCoachQuestion({
      client,
      question: '  Why have my pull-ups stalled?  ',
    });

    expect(result.route).toMatchObject({
      intent: 'strength_progress',
      scopes: ['strength'],
      exerciseQuery: 'Pull-up',
      labMarkerId: null,
    });
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.input).toEqual({
      question: 'Why have my pull-ups stalled?',
      availableScopes: [
        'strength',
        'nutrition',
        'safety_recovery',
        'labs',
        'goal',
      ],
    });
    const serialized = JSON.stringify(client.requests[0]?.input);
    expect(serialized).not.toContain('userId');
    expect(serialized).not.toContain('workoutSessions');
    expect(serialized).not.toContain('foodEntries');
    expect(serialized).not.toContain('labResults');
  });

  it('rejects empty or overlong questions before the model client is called', async () => {
    const client = new CapturingClient();
    await expect(
      routeCoachQuestion({ client, question: '   ' }),
    ).rejects.toMatchObject({
      code: 'COACH_INVALID_QUESTION',
    });
    await expect(
      routeCoachQuestion({ client, question: 'x'.repeat(601) }),
    ).rejects.toMatchObject({ code: 'COACH_INVALID_QUESTION' });
    expect(client.requests).toHaveLength(0);
  });

  it('rejects a model route that requests a disabled scope', async () => {
    const client = new CapturingClient();
    await expect(
      routeCoachQuestion({
        client,
        question: 'Why is my recovery poor?',
        availableScopes: ['nutrition'],
      }),
    ).rejects.toMatchObject({
      code: 'COACH_QUESTION_ROUTER_SCOPE_VIOLATION',
    });
  });
});
