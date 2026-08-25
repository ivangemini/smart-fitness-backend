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
});

describe('OpenAI-compatible managed-media environment', () => {
  it('accepts existing social moderation credentials for automatic media moderation', () => {
    const env = loadEnv(baseProductionEnv());

    expect(env.MEDIA_CLASSIFIER_PROVIDER).toBe('openai_compatible');
    expect(env.MEDIA_OCR_PROVIDER).toBe('openai_compatible');
    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(true);
  });

  it('fails closed when shared model credentials are incomplete', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        SOCIAL_CONTENT_MODERATION_API_KEY: '',
      }),
    ).toThrow(/required for the enabled capability/u);
  });

  it('requires HTTPS for the shared model endpoint in production', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        SOCIAL_CONTENT_MODERATION_BASE_URL: 'http://model.example.test/v1',
      }),
    ).toThrow(/must use HTTPS/u);
  });
});
