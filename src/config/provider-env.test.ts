import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const baseProductionEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

const storageAndDeliveryEnv = (): NodeJS.ProcessEnv => ({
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
});

const completeManagedMediaEnv = (): NodeJS.ProcessEnv => ({
  ...storageAndDeliveryEnv(),
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'configured-rekognition-secret',
});

const completeResendEnv = (): NodeJS.ProcessEnv => ({
  PASSWORD_RESET_DELIVERY_PROVIDER: 'resend',
  PASSWORD_RESET_DELIVERY_API_KEY: 're_configured_mail_key',
  PASSWORD_RESET_FROM_ADDRESS: 'no-reply@example.test',
  PASSWORD_RESET_APP_LINK_BASE_URL:
    'https://app.example.test/auth/reset-password',
  PASSWORD_RESET_DELIVERY_TIMEOUT_MS: '8000',
  PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS: '3',
});

describe('provider environment validation', () => {
  it('keeps missing provider configuration disabled by default', () => {
    const env = loadEnv(baseProductionEnv());

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(env.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED).toBe(false);
    expect(env.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
    expect(env.PRIVATE_OBJECT_STORAGE_PROVIDER).toBe('unavailable');
    expect(env.PASSWORD_RESET_DELIVERY_PROVIDER).toBe('unavailable');
  });

  it('does not activate capabilities from credentials alone', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...completeManagedMediaEnv(),
      ...completeResendEnv(),
    });

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(env.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED).toBe(false);
    expect(env.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
    expect(env.PASSWORD_RESET_DELIVERY_PROVIDER).toBe('resend');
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

  it('allows explicit manual review with production storage and unavailable classifier/OCR', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...storageAndDeliveryEnv(),
      SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
      SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: 'true',
      MEDIA_CLASSIFIER_PROVIDER: 'unavailable',
      MEDIA_OCR_PROVIDER: 'unavailable',
    });

    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(true);
    expect(env.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED).toBe(true);
    expect(env.MEDIA_CLASSIFIER_PROVIDER).toBe('unavailable');
    expect(env.MEDIA_OCR_PROVIDER).toBe('unavailable');
  });

  it('still rejects memory moderation providers in manual review production mode', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...storageAndDeliveryEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: 'true',
        MEDIA_CLASSIFIER_PROVIDER: 'memory',
        MEDIA_OCR_PROVIDER: 'memory',
      }),
    ).toThrow(/in-memory provider/u);
  });

  it('rejects incomplete enabled Resend configuration', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        PASSWORD_RESET_DELIVERY_ENABLED: 'true',
        PASSWORD_RESET_DELIVERY_PROVIDER: 'resend',
      }),
    ).toThrow(/required for the enabled capability/u);
  });

  it('rejects unsafe Resend secrets and reset routes', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeResendEnv(),
        PASSWORD_RESET_DELIVERY_API_KEY: 'unsafe\nmail-key',
      }),
    ).toThrow(/Resend API key is invalid/u);
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeResendEnv(),
        PASSWORD_RESET_DELIVERY_ENABLED: 'true',
        PASSWORD_RESET_APP_LINK_BASE_URL: 'https://app.example.test/',
      }),
    ).toThrow(/exact trusted HTTPS route/u);
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeResendEnv(),
        PASSWORD_RESET_DELIVERY_ENABLED: 'true',
        PASSWORD_RESET_APP_LINK_BASE_URL:
          'https://app.example.test/auth/reset-password?token=preset',
      }),
    ).toThrow(/exact trusted HTTPS route/u);
  });

  it('accepts complete Resend configuration when explicitly enabled', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...completeResendEnv(),
      PASSWORD_RESET_DELIVERY_ENABLED: 'true',
    });

    expect(env.PASSWORD_RESET_DELIVERY_PROVIDER).toBe('resend');
    expect(env.PASSWORD_RESET_DELIVERY_ENABLED).toBe(true);
    expect(env.PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS).toBe(3);
  });

  it('rejects the obsolete generic external HTTP selector', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        PASSWORD_RESET_DELIVERY_PROVIDER: 'external_http',
      }),
    ).toThrow();
  });

  it('accepts complete selected media provider configuration when enabled', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...completeManagedMediaEnv(),
      SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
    });

    expect(env.MEDIA_CLASSIFIER_PROVIDER).toBe('amazon_rekognition');
    expect(env.MEDIA_OCR_PROVIDER).toBe('amazon_rekognition');
    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(true);
  });

  it('rejects incomplete enabled Rekognition configuration', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_SECRET_ACCESS_KEY: '',
      }),
    ).toThrow(/required for the enabled capability/u);
  });

  it('rejects unsupported regions and reflective credential shapes', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_REGION: 'not-a-real-region',
      }),
    ).toThrow();
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'unsafe\nsecret',
      }),
    ).toThrow(/invalid/u);
  });
});
