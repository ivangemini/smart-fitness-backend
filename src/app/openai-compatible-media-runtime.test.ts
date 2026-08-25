import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import { createConfiguredOpenAiCompatibleMediaProviders } from './openai-compatible-media-runtime.js';

const sharedConfig: Partial<AppConfig> = {
  SOCIAL_CONTENT_MODERATION_BASE_URL: 'https://model.example.test/v1',
  SOCIAL_CONTENT_MODERATION_API_KEY: 'configured-secret',
  SOCIAL_CONTENT_MODERATION_MODEL: 'vision-test',
  MEDIA_CLASSIFIER_TIMEOUT_MS: 8_000,
  MEDIA_OCR_TIMEOUT_MS: 8_000,
};

describe('openai-compatible media runtime', () => {
  it('composes both selected media providers from the existing moderation credentials', () => {
    const runtime = createConfiguredOpenAiCompatibleMediaProviders({
      ...sharedConfig,
      MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
      MEDIA_OCR_PROVIDER: 'openai_compatible',
    });

    expect(runtime.classifierConfigured).toBe(true);
    expect(runtime.ocrConfigured).toBe(true);
    expect(runtime.classifierProvider).toBeDefined();
    expect(runtime.ocrProvider).toBeDefined();
  });

  it('supports selecting only one provider without claiming the other is configured', () => {
    const runtime = createConfiguredOpenAiCompatibleMediaProviders({
      ...sharedConfig,
      MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
      MEDIA_OCR_PROVIDER: 'unavailable',
    });

    expect(runtime.classifierConfigured).toBe(true);
    expect(runtime.ocrConfigured).toBe(false);
    expect(runtime.classifierProvider).toBeDefined();
    expect(runtime.ocrProvider).toBeUndefined();
  });

  it('fails closed when shared model credentials are incomplete', () => {
    const runtime = createConfiguredOpenAiCompatibleMediaProviders({
      ...sharedConfig,
      SOCIAL_CONTENT_MODERATION_API_KEY: undefined,
      MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
      MEDIA_OCR_PROVIDER: 'openai_compatible',
    });

    expect(runtime).toEqual({
      classifierConfigured: false,
      ocrConfigured: false,
    });
  });
});
