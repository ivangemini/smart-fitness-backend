import { describe, expect, it } from 'vitest';

import { buildLabProcessingReadinessManifest } from './lab-processing-readiness.js';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'access-secret-that-is-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'refresh-secret-that-is-at-least-32-characters',
} satisfies NodeJS.ProcessEnv;

describe('Labs processing readiness manifest', () => {
  it('stays disabled and non-ready by default', () => {
    expect(buildLabProcessingReadinessManifest(baseEnv)).toMatchObject({
      schemaVersion: 1,
      feature: 'labs_processing',
      enabled: false,
      extractionReady: false,
      ready: false,
    });
  });

  it('reports readiness without exposing credentials', () => {
    const env = {
      ...baseEnv,
      LAB_PROCESSING_ENABLED: 'true',
      LAB_EXTRACTION_PROVIDER: 'gemini',
      LAB_GEMINI_API_KEY: 'super-secret-gemini-key',
      LAB_GEMINI_MODEL: 'gemini-labs-model',
      PRIVATE_OBJECT_STORAGE_PROVIDER: 'memory',
    } satisfies NodeJS.ProcessEnv;
    const manifest = buildLabProcessingReadinessManifest(env);
    expect(manifest).toMatchObject({
      enabled: true,
      storageReady: true,
      extractionReady: true,
      ready: true,
    });
    const serialized = JSON.stringify(manifest);
    expect(serialized).not.toContain('super-secret-gemini-key');
    expect(serialized).not.toContain('DATABASE_URL');
    expect(serialized).not.toContain('userId');
    expect(serialized).not.toContain('documentId');
  });
});
