import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import {
  DeterministicMemoryMediaDeliveryProvider,
  S3CompatibleMediaDeliveryProvider,
} from '../modules/media-delivery/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import {
  DeterministicMemoryObjectStorageProvider,
  S3CompatiblePrivateObjectStorageProvider,
} from '../modules/object-storage/index.js';
import type { PasswordResetDelivery } from '../services/auth/index.js';
import { createProviderRuntime } from './provider-runtime.js';

const classifierProvider: MediaClassifierProvider = {
  async classifyImage() {
    return {
      status: 'completed',
      provider: 'test',
      model: 'test',
      latencyMs: 0,
      output: {},
    };
  },
};

const ocrProvider: MediaOcrProvider = {
  async extractText() {
    return {
      status: 'completed',
      provider: 'test',
      model: 'test',
      latencyMs: 0,
      output: {},
    };
  },
};

const passwordResetDelivery: PasswordResetDelivery = {
  enabled: true,
  async send() {},
};

const configuredProviderSettings: Partial<AppConfig> = {
  NODE_ENV: 'production',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'rekognition-secret',
  PASSWORD_RESET_DELIVERY_PROVIDER: 'resend',
  PASSWORD_RESET_DELIVERY_API_KEY: 're_test_mail_secret',
  PASSWORD_RESET_FROM_ADDRESS: 'no-reply@example.test',
  PASSWORD_RESET_APP_LINK_BASE_URL:
    'https://app.example.test/auth/reset-password',
};

const manualReviewProviderSettings: Partial<AppConfig> = {
  NODE_ENV: 'production',
  SOCIAL_MEDIA_UPLOADS_ENABLED: true,
  SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: true,
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
  MEDIA_CLASSIFIER_PROVIDER: 'unavailable',
  MEDIA_OCR_PROVIDER: 'unavailable',
};

describe('provider composition runtime', () => {
  it('preserves safe disabled defaults without provider configuration', () => {
    const runtime = createProviderRuntime({ NODE_ENV: 'production' });

    expect(runtime.capabilities.managedAvatars).toMatchObject({
      configured: false,
      ready: false,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.capabilities.passwordReset).toMatchObject({
      configured: false,
      ready: false,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.objectStorageProvider).toBeUndefined();
    expect(runtime.mediaDeliveryProvider).toBeUndefined();
    expect(runtime.passwordResetDelivery.enabled).toBe(false);
  });

  it('composes configured production providers without activating products', () => {
    const runtime = createProviderRuntime(configuredProviderSettings);
    const summary = JSON.stringify(runtime.configurationSummary);

    expect(runtime.objectStorageProvider).toBeInstanceOf(
      S3CompatiblePrivateObjectStorageProvider,
    );
    expect(runtime.mediaDeliveryProvider).toBeInstanceOf(
      S3CompatibleMediaDeliveryProvider,
    );
    expect(runtime.passwordResetDelivery.enabled).toBe(true);
    expect(runtime.configurationSummary.privateObjectStorage).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.configurationSummary.immutableMediaDelivery).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.configurationSummary.passwordResetDelivery).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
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
    expect(runtime.capabilities.immutableMediaDelivery.ready).toBe(true);
    expect(runtime.capabilities.managedAvatars.ready).toBe(true);
    expect(runtime.capabilities.passwordReset.ready).toBe(true);
    expect(summary).not.toContain('private-secret');
    expect(summary).not.toContain('delivery-secret');
    expect(summary).not.toContain('rekognition-secret');
    expect(summary).not.toContain('re_test_mail_secret');
    expect(summary).not.toContain('AKIDEXAMPLE');
    expect(summary).not.toContain('eu-west-1');
    expect(summary).not.toContain('storage.example.test');
    expect(summary).not.toContain('media.example.test');
    expect(summary).not.toContain('no-reply@example.test');
    expect(summary).not.toContain('auth/reset-password');
  });

  it('reports managed media available through explicit manual review', () => {
    const runtime = createProviderRuntime(manualReviewProviderSettings);

    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.capabilities.managedAvatars).toMatchObject({
      configured: true,
      ready: true,
      enabled: true,
      state: 'available',
    });
    expect(runtime.capabilities.workoutPostImages.state).toBe('available');
    expect(runtime.capabilities.mediaModeration).toMatchObject({
      configured: true,
      ready: true,
      enabled: true,
      state: 'available',
    });
    expect(runtime.capabilities.immutableMediaDelivery.state).toBe('available');
  });

  it('does not create providers from incomplete settings', () => {
    const runtime = createProviderRuntime({
      NODE_ENV: 'production',
      PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
      PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
      PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
      PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
      IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
      IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://origin.example.test',
      IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
      IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
      IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
      IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
      MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
      MEDIA_OCR_PROVIDER: 'amazon_rekognition',
      AMAZON_REKOGNITION_REGION: 'eu-west-1',
      AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
      PASSWORD_RESET_DELIVERY_PROVIDER: 'resend',
      PASSWORD_RESET_DELIVERY_API_KEY: 're_incomplete_key',
      PASSWORD_RESET_FROM_ADDRESS: 'no-reply@example.test',
      PASSWORD_RESET_APP_LINK_BASE_URL: 'https://app.example.test/',
    });

    expect(runtime.objectStorageProvider).toBeUndefined();
    expect(runtime.mediaDeliveryProvider).toBeUndefined();
    expect(runtime.passwordResetDelivery.enabled).toBe(false);
    expect(runtime.configurationSummary.privateObjectStorage).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.immutableMediaDelivery).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.passwordResetDelivery).toMatchObject({
      configured: false,
      ready: false,
    });
  });

  it('makes configured Resend available only with explicit enablement', () => {
    const runtime = createProviderRuntime({
      ...configuredProviderSettings,
      PASSWORD_RESET_DELIVERY_ENABLED: true,
    });

    expect(runtime.capabilities.passwordReset).toMatchObject({
      sourceSupported: true,
      configured: true,
      ready: true,
      enabled: true,
      state: 'available',
    });
  });

  it('makes capabilities available with explicit test overrides', () => {
    const runtime = createProviderRuntime(
      {
        NODE_ENV: 'test',
        SOCIAL_MEDIA_UPLOADS_ENABLED: true,
        PASSWORD_RESET_DELIVERY_ENABLED: true,
      },
      {
        objectStorageProvider: new DeterministicMemoryObjectStorageProvider(),
        mediaDeliveryProvider: new DeterministicMemoryMediaDeliveryProvider(),
        mediaClassifierProvider: classifierProvider,
        mediaOcrProvider: ocrProvider,
        passwordResetDelivery,
      },
    );

    expect(runtime.capabilities.managedAvatars.state).toBe('available');
    expect(runtime.capabilities.workoutPostImages.state).toBe('available');
    expect(runtime.capabilities.mediaModeration.state).toBe('available');
    expect(runtime.capabilities.immutableMediaDelivery.state).toBe('available');
    expect(runtime.capabilities.passwordReset.state).toBe('available');
  });
});
