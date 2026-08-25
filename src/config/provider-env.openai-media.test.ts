import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

const baseProductionEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
  SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'configured-access-key',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'configured-secret-key',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://delivery-origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'configured-access-key',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'configured-secret-key',
  MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
  MEDIA_OCR_PROVIDER: 'openai_compatible',
  SOCIAL_CONTENT_MODERATION_PROVIDER: 'openai_compatible',
  SOCIAL_CONTENT_MODERATION_BASE_URL: 'https://moderation.example.test/v1',
  SOCIAL_CONTENT_MODERATION_API_KEY: 'configured-moderation-secret',
  SOCIAL_CONTENT_MODERATION_MODEL: 'vision-model',
});

describe('OpenAI-compatible managed-media production env', () => {
  it('accepts automatic image moderation without AWS credentials', () => {
    const env = loadEnv(baseProductionEnv());

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(true);
    expect(env.MEDIA_CLASSIFIER_PROVIDER).toBe('openai_compatible');
    expect(env.MEDIA_OCR_PROVIDER).toBe('openai_compatible');
    expect(env.AMAZON_REKOGNITION_ACCESS_KEY_ID).toBeUndefined();
    expect(env.AMAZON_REKOGNITION_SECRET_ACCESS_KEY).toBeUndefined();
  });

  it('rejects missing shared moderation credentials', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        SOCIAL_CONTENT_MODERATION_API_KEY: '',
      }),
    ).toThrow(/SOCIAL_CONTENT_MODERATION_API_KEY is required/u);
  });

  it('requires HTTPS for the shared production moderation endpoint', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        SOCIAL_CONTENT_MODERATION_BASE_URL: 'http://moderation.example.test/v1',
      }),
    ).toThrow(/must use HTTPS/u);
  });
});
