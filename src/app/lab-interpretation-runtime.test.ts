import { describe, expect, it, vi } from 'vitest';

import type { StructuredModelClient } from '../modules/coach/agents/index.js';
import type { LabInterpretationExecutionProvider } from '../services/labs/index.js';
import { createConfiguredLabInterpretationProvider } from './lab-interpretation-runtime.js';

const modelClient = (): StructuredModelClient => ({
  generateStructured: vi.fn(),
});

const providerOverride = (): LabInterpretationExecutionProvider => ({
  generate: vi.fn(),
});

describe('createConfiguredLabInterpretationProvider', () => {
  it('keeps interpretation fail closed by default', () => {
    expect(
      createConfiguredLabInterpretationProvider({
        config: {},
        modelClient: modelClient(),
      }),
    ).toBeUndefined();
  });

  it('composes the structured model provider only when explicitly enabled', () => {
    const provider = createConfiguredLabInterpretationProvider({
      config: { LAB_INTERPRETATION_ENABLED: true },
      modelClient: modelClient(),
    });

    expect(provider).toBeDefined();
    expect(typeof provider?.generate).toBe('function');
  });

  it('fails fast when enabled without a structured model client', () => {
    expect(() =>
      createConfiguredLabInterpretationProvider({
        config: { LAB_INTERPRETATION_ENABLED: true },
      }),
    ).toThrow(
      'LAB_INTERPRETATION_ENABLED requires an available structured model client',
    );
  });

  it('preserves an explicit provider override without enabling the config gate', () => {
    const override = providerOverride();

    expect(
      createConfiguredLabInterpretationProvider({
        config: {},
        providerOverride: override,
      }),
    ).toBe(override);
  });
});
