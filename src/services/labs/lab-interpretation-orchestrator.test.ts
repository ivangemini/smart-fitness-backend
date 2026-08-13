import { describe, expect, it, vi } from 'vitest';

import type { LabInterpretationContext } from '../../modules/labs/interpretation-context.js';
import { LabInterpretationOrchestrator } from './lab-interpretation-orchestrator.js';

const context: LabInterpretationContext = {
  version: 1,
  scope: 'confirmed_structured_facts_only',
  current: {
    documentId: 'current-doc',
    collectedAt: '2026-08-01T12:00:00.000Z',
    results: [
      {
        markerId: 'glucose',
        value: 5,
        unit: 'mmol/L',
        semanticState: 'in_range',
        referenceInterval: { low: 3.9, high: 5.5, unit: 'mmol/L' },
        collectedAt: '2026-08-01T12:00:00.000Z',
      },
    ],
  },
  previous: {
    documentId: 'previous-doc',
    collectedAt: '2026-07-01T12:00:00.000Z',
    results: [
      {
        markerId: 'glucose',
        value: 5.1,
        unit: 'mmol/L',
        semanticState: 'in_range',
        referenceInterval: { low: 3.9, high: 5.5, unit: 'mmol/L' },
        collectedAt: '2026-07-01T12:00:00.000Z',
      },
    ],
  },
  comparison: [{ markerId: 'glucose', state: 'stable' }],
  guardrails: {
    classificationIsNotDiagnosis: true,
    comparisonIsNotHealthOutcome: true,
    treatmentMutationAllowed: false,
    rawDocumentIncluded: false,
  },
};

const output = {
  version: 1 as const,
  provider: 'test',
  model: 'test-model',
  findings: [
    {
      kind: 'trend_context' as const,
      markerIds: ['glucose'],
      summary: 'Glucose stayed within the supplied laboratory interval.',
      confidence: 0.9,
      sourceDocumentIds: ['previous-doc', 'current-doc'],
      sourceMarkerIds: ['glucose'],
    },
  ],
};

describe('LabInterpretationOrchestrator', () => {
  it('records successful bounded execution metadata', async () => {
    const start = vi.fn(async () => ({ id: 'run-1' }));
    const succeed = vi.fn(async () => ({ id: 'run-1' }));
    const fail = vi.fn();
    const orchestrator = new LabInterpretationOrchestrator({
      context: { build: vi.fn(async () => context) } as never,
      audit: { start, succeed, fail } as never,
      provider: {
        generate: vi.fn(async () => ({
          provider: 'test',
          model: 'test-model',
          output,
          latencyMs: 42,
          usage: { inputTokens: 100, outputTokens: 20 },
        })),
      },
      now: () => new Date('2026-08-13T12:00:00.000Z'),
    });

    await expect(
      orchestrator.run({ userId: 'owner', documentId: 'current-doc' }),
    ).resolves.toMatchObject({
      runId: 'run-1',
      contextVersion: 1,
      output,
    });
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner',
        documentId: 'current-doc',
        previousDocumentId: 'previous-doc',
        inputMarkerCount: 1,
      }),
    );
    expect(succeed).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: 'run-1',
        provider: 'test',
        model: 'test-model',
        findingCount: 1,
        latencyMs: 42,
        inputTokens: 100,
        outputTokens: 20,
      }),
    );
    expect(fail).not.toHaveBeenCalled();
  });

  it('records failed audit state when provider output violates provenance', async () => {
    const fail = vi.fn(async () => ({ id: 'run-2' }));
    const orchestrator = new LabInterpretationOrchestrator({
      context: { build: vi.fn(async () => context) } as never,
      audit: {
        start: vi.fn(async () => ({ id: 'run-2' })),
        succeed: vi.fn(),
        fail,
      } as never,
      provider: {
        generate: vi.fn(async () => ({
          provider: 'test',
          model: 'test-model',
          output: {
            ...output,
            findings: [
              { ...output.findings[0]!, sourceMarkerIds: ['foreign-marker'] },
            ],
          },
          latencyMs: 10,
        })),
      },
    });

    await expect(
      orchestrator.run({ userId: 'owner', documentId: 'current-doc' }),
    ).rejects.toThrow();
    expect(fail).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'run-2', userId: 'owner' }),
    );
  });

  it('records failed audit state when provider execution throws', async () => {
    const fail = vi.fn(async () => ({ id: 'run-3' }));
    const orchestrator = new LabInterpretationOrchestrator({
      context: { build: vi.fn(async () => context) } as never,
      audit: {
        start: vi.fn(async () => ({ id: 'run-3' })),
        succeed: vi.fn(),
        fail,
      } as never,
      provider: {
        generate: vi.fn(async () => {
          throw new Error('provider unavailable');
        }),
      },
    });

    await expect(
      orchestrator.run({ userId: 'owner', documentId: 'current-doc' }),
    ).rejects.toThrow('provider unavailable');
    expect(fail).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'run-3', userId: 'owner' }),
    );
  });
});
