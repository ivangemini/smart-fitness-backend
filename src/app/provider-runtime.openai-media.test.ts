import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import { createProviderRuntime } from './provider-runtime.js';

const config: Partial<AppConfig> = {
  NODE_ENV: 'production',
  SOCIAL_MEDIA_UPLOADS_ENABLED: true,
  SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: false,
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://delivery.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
  MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
  MEDIA_OCR_PROVIDER: 'openai_compatible',
  SOCIAL_CONTENT_MODERATION_BASE_URL: 'https://model.example.test/v1',
  SOCIAL_CONTENT_MODERATION_API_KEY: 'configured-model-secret',
  SOCIAL_CONTENT_MODERATION_MODEL: 'vision-test',
};

describe('provider runtime with OpenAI-compatible media moderation', () => {
  it('reports automatic managed media ready without Rekognition credentials', () => {
    const runtime = createProviderRuntime(config);
    const summary = JSON.stringify(runtime.configurationSummary);

    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: true,
      ready: true,
      enabled: true,
      state: 'available',
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: true,
      ready: true,
      enabled: true,
      state: 'available',
    });
    expect(runtime.capabilities.mediaModeration.state).toBe('available');
    expect(runtime.capabilities.managedAvatars.state).toBe('available');
    expect(runtime.capabilities.workoutPostImages.state).toBe('available');
    expect(summary).not.toContain('configured-model-secret');
    expect(summary).not.toContain('model.example.test');
    expect(summary).not.toContain('vision-test');
  });

  it('fails closed when selected provider credentials are absent', () => {
    const runtime = createProviderRuntime({
      ...config,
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
    expect(runtime.capabilities.mediaModeration).toMatchObject({
      configured: false,
      ready: false,
    });
  });
});
