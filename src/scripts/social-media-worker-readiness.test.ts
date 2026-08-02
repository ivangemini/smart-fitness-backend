import { describe, expect, it } from 'vitest';

import {
  runSocialMediaWorkerReadiness,
  SocialMediaWorkerReadinessError,
} from './social-media-worker-readiness.js';

const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

describe('social media worker readiness CLI', () => {
  it('returns a strict privacy-safe manifest without opening the database', () => {
    const manifest = runSocialMediaWorkerReadiness([], validEnv());

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.cleanup.state).toBe('configuration_required');
    expect(manifest.deliveryProcess.state).toBe('configuration_required');
    expect(manifest.moderationProcess.state).toBe('configuration_required');
    expect(manifest.uploadExpiry.state).toBe('configuration_required');
    expect(JSON.stringify(manifest)).not.toMatch(
      /database|providerName|endpoint|bucket|region|secret|apiKey|userId|assetId|objectKey|email|token/u,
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
