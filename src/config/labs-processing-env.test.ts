import { describe, expect, it } from 'vitest';

import { readLabProcessingConfig } from './labs-processing-env.js';

describe('Labs processing environment', () => {
  it('is fail closed by default', () => {
    expect(readLabProcessingConfig({})).toMatchObject({
      LAB_PROCESSING_ENABLED: false,
      LAB_EXTRACTION_PROVIDER: 'unavailable',
    });
  });

  it('accepts an explicitly configured Gemini extraction runtime', () => {
    expect(
      readLabProcessingConfig({
        LAB_PROCESSING_ENABLED: 'true',
        LAB_EXTRACTION_PROVIDER: 'gemini',
        LAB_GEMINI_API_KEY: 'server-only-secret',
        LAB_GEMINI_MODEL: 'gemini-labs-model',
        LAB_GEMINI_TIMEOUT_MS: '30000',
      }),
    ).toMatchObject({
      LAB_PROCESSING_ENABLED: true,
      LAB_EXTRACTION_PROVIDER: 'gemini',
      LAB_GEMINI_API_KEY: 'server-only-secret',
      LAB_GEMINI_MODEL: 'gemini-labs-model',
      LAB_GEMINI_TIMEOUT_MS: 30_000,
    });
  });

  it('rejects incomplete enabled configuration', () => {
    expect(() =>
      readLabProcessingConfig({ LAB_PROCESSING_ENABLED: 'true' }),
    ).toThrow();
  });

  it('treats blank disabled credentials as unconfigured', () => {
    const config = readLabProcessingConfig({
      LAB_PROCESSING_ENABLED: 'false',
      LAB_GEMINI_API_KEY: '',
      LAB_GEMINI_MODEL: '',
    });
    expect(config.LAB_GEMINI_API_KEY).toBeUndefined();
    expect(config.LAB_GEMINI_MODEL).toBeUndefined();
  });
});
