import { describe, expect, it } from 'vitest';

import {
  isSocialMediaWorkerReadinessReady,
  runSocialMediaWorkerReadiness,
  SocialMediaWorkerReadinessError,
} from './social-media-worker-readiness.js';

const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

const configuredEnv = (): NodeJS.ProcessEnv => ({
  ...validEnv(),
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
});

describe('social media worker readiness CLI', () => {
  it('returns a strict privacy-safe manifest without opening the database', () => {
    const manifest = runSocialMediaWorkerReadiness([], validEnv());

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.cleanup.state).toBe('configuration_required');
    expect(manifest.deliveryProcess.state).toBe('configuration_required');
    expect(manifest.moderationProcess.state).toBe('configuration_required');
    expect(manifest.uploadExpiry.state).toBe('configuration_required');
    expect(isSocialMediaWorkerReadinessReady(manifest)).toBe(false);
    expect(JSON.stringify(manifest)).not.toMatch(
      /database|providerName|endpoint|bucket|region|secret|apiKey|userId|assetId|objectKey|email|token/u,
    );
  });

  it('marks every media worker operation ready from complete source configuration', () => {
    const manifest = runSocialMediaWorkerReadiness([], configuredEnv());

    expect(manifest.cleanup.state).toBe('ready');
    expect(manifest.deliveryProcess.state).toBe('ready');
    expect(manifest.deliveryRecovery.state).toBe('ready');
    expect(manifest.moderationProcess.state).toBe('ready');
    expect(manifest.moderationRecovery.state).toBe('ready');
    expect(manifest.uploadExpiry.state).toBe('ready');
    expect(isSocialMediaWorkerReadinessReady(manifest)).toBe(true);
    expect(JSON.stringify(manifest)).not.toMatch(
      /endpoint|bucket|region|secret|access|token/u,
    );
  });

  it('rejects all command-line arguments', () => {
    expect(() =>
      runSocialMediaWorkerReadiness(['--show-secrets'], validEnv()),
    ).toThrow(SocialMediaWorkerReadinessError);
  });

  it('maps invalid environment configuration to one bounded error kind', () => {
    let caught: unknown;
    try {
      runSocialMediaWorkerReadiness([], { NODE_ENV: 'production' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SocialMediaWorkerReadinessError);
    expect(caught).toMatchObject({ kind: 'configuration_invalid' });
  });
});
