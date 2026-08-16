import { describe, expect, it, vi } from 'vitest';

import type { LabDocumentExtractionProvider } from '../modules/labs/index.js';
import { readLabProcessingConfig } from '../config/labs-processing-env.js';
import { createConfiguredLabExtractionProvider } from './lab-extraction-runtime.js';

const override = (): LabDocumentExtractionProvider => ({ extract: vi.fn() });

describe('createConfiguredLabExtractionProvider', () => {
  it('returns no provider while processing is disabled', () => {
    expect(
      createConfiguredLabExtractionProvider({
        config: readLabProcessingConfig({}),
      }),
    ).toBeUndefined();
  });

  it('preserves an explicit override without enabling provider configuration', () => {
    const provider = override();
    expect(
      createConfiguredLabExtractionProvider({
        config: readLabProcessingConfig({}),
        providerOverride: provider,
      }),
    ).toBe(provider);
  });

  it('constructs the Gemini provider only for an explicitly enabled runtime', () => {
    const provider = createConfiguredLabExtractionProvider({
      config: readLabProcessingConfig({
        LAB_PROCESSING_ENABLED: 'true',
        LAB_EXTRACTION_PROVIDER: 'gemini',
        LAB_GEMINI_API_KEY: 'secret',
        LAB_GEMINI_MODEL: 'gemini-labs-model',
      }),
      fetchImpl: vi.fn(),
    });
    expect(provider).toBeDefined();
    expect(typeof provider?.extract).toBe('function');
  });
});
