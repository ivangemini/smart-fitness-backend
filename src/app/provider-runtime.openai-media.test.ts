import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import {
  OpenAiCompatibleMediaClassifierProvider,
  OpenAiCompatibleMediaOcrProvider,
} from '../modules/media-moderation/index.js';
import { createProviderRuntime } from './provider-runtime.js';

const openAiMediaConfig: Partial<AppConfig> = {
  NODE_ENV: 'production',
  MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
  MEDIA_OCR_PROVIDER: 'openai_compatible',
  SOCIAL_CONTENT_MODERATION_BASE_URL: 'https://moderation.example.test/v1',
  SOCIAL_CONTENT_MODERATION_API_KEY: 'shared-social-moderation-secret',
  SOCIAL_CONTENT_MODERATION_MODEL: 'vision-model',
  MEDIA_CLASSIFIER_TIMEOUT_MS: 8_000,
  MEDIA_OCR_TIMEOUT_MS: 8_000,
};

describe('provider runtime OpenAI-compatible media composition', () => {
  it('reuses the social moderation endpoint, key and model for image classifier/OCR', () => {
    const runtime = createProviderRuntime(openAiMediaConfig);
    const summary = JSON.stringify(runtime.configurationSummary);

    expect(runtime.mediaClassifierProvider).toBeInstanceOf(
      OpenAiCompatibleMediaClassifierProvider,
    );
    expect(runtime.mediaOcrProvider).toBeInstanceOf(
      OpenAiCompatibleMediaOcrProvider,
    );
    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(summary).not.toContain('shared-social-moderation-secret');
    expect(summary).not.toContain('moderation.example.test');
    expect(summary).not.toContain('vision-model');
  });

  it('stays unavailable when shared OpenAI-compatible credentials are incomplete', () => {
    const runtime = createProviderRuntime({
      ...openAiMediaConfig,
      SOCIAL_CONTENT_MODERATION_API_KEY: undefined,
    });

    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: false,
      ready: false,
    });
  });
});
