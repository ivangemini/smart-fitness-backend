import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { loadEnv } from './env.js';

const baseProductionEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

const completeManagedMediaEnv = (): NodeJS.ProcessEnv => ({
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
  MEDIA_CLASSIFIER_PROVIDER: 'external_http',
  MEDIA_CLASSIFIER_ENDPOINT_URL: 'https://classifier.example.test',
  MEDIA_CLASSIFIER_API_KEY: 'configured-classifier-key',
  MEDIA_CLASSIFIER_MODEL: 'classifier-model',
  MEDIA_OCR_PROVIDER: 'external_http',
  MEDIA_OCR_ENDPOINT_URL: 'https://ocr.example.test',
  MEDIA_OCR_API_KEY: 'configured-ocr-key',
  MEDIA_OCR_MODEL: 'ocr-model',
});

describe('provider environment validation', () => {
  it('keeps missing provider configuration disabled by default', () => {
    const env = loadEnv(baseProductionEnv());

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(env.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
    expect(env.PRIVATE_OBJECT_STORAGE_PROVIDER).toBe('unavailable');
    expect(env.PASSWORD_RESET_DELIVERY_PROVIDER).toBe('unavailable');
  });

  it('does not activate capabilities from credentials alone', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...completeManagedMediaEnv(),
      PASSWORD_RESET_DELIVERY_PROVIDER: 'external_http',
      PASSWORD_RESET_DELIVERY_ENDPOINT_URL: 'https://mail.example.test',
      PASSWORD_RESET_DELIVERY_API_KEY: 'configured-mail-key',
      PASSWORD_RESET_FROM_ADDRESS: 'no-reply@example.test',
      PASSWORD_RESET_APP_LINK_BASE_URL: 'https://app.example.test/reset',
    });

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(env.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
  });

  it('rejects enabled production capabilities using memory providers', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        PRIVATE_OBJECT_STORAGE_PROVIDER: 'memory',
        IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 'memory',
        MEDIA_CLASSIFIER_PROVIDER: 'memory',
        MEDIA_OCR_PROVIDER: 'memory',
      }),
    ).toThrow(/production provider/u);
  });

  it('rejects incomplete enabled production configuration', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        PASSWORD_RESET_DELIVERY_ENABLED: 'true',
        PASSWORD_RESET_DELIVERY_PROVIDER: 'external_http',
      }),
    ).toThrow(/required for the enabled capability/u);
  });

  it('recognizes storage and delivery support while rejecting remaining gaps', () => {
    try {
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
      });
      throw new Error('Expected production provider validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(ZodError);
      if (!(error instanceof ZodError)) throw error;
      const unavailablePaths = error.issues
        .filter((issue) =>
          issue.message.includes('not available in this source version'),
        )
        .map((issue) => String(issue.path[0]));

      expect(unavailablePaths).not.toContain('PRIVATE_OBJECT_STORAGE_PROVIDER');
      expect(unavailablePaths).not.toContain(
        'IMMUTABLE_MEDIA_DELIVERY_PROVIDER',
      );
      expect(unavailablePaths).toEqual(
        expect.arrayContaining([
          'MEDIA_CLASSIFIER_PROVIDER',
          'MEDIA_OCR_PROVIDER',
        ]),
      );
    }
  });
});
