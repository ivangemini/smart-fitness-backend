import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const TEMPLATE_PATHS = ['.env.example', '.env.production.example'] as const;
const PRODUCTION_COMPOSE_PATH = 'docker-compose.prod.yml';

const PROVIDER_ENV_KEYS = [
  'SOCIAL_MEDIA_UPLOADS_ENABLED',
  'SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED',
  'SOCIAL_MEDIA_WORKER_CONCURRENCY',
  'PRIVATE_OBJECT_STORAGE_PROVIDER',
  'PRIVATE_OBJECT_STORAGE_ENDPOINT_URL',
  'PRIVATE_OBJECT_STORAGE_REGION',
  'PRIVATE_OBJECT_STORAGE_BUCKET',
  'PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID',
  'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
  'PRIVATE_OBJECT_STORAGE_TIMEOUT_MS',
  'IMMUTABLE_MEDIA_DELIVERY_PROVIDER',
  'IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL',
  'IMMUTABLE_MEDIA_DELIVERY_REGION',
  'IMMUTABLE_MEDIA_DELIVERY_BUCKET',
  'IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL',
  'IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID',
  'IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY',
  'IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS',
  'AMAZON_REKOGNITION_REGION',
  'AMAZON_REKOGNITION_ACCESS_KEY_ID',
  'AMAZON_REKOGNITION_SECRET_ACCESS_KEY',
  'AMAZON_REKOGNITION_SESSION_TOKEN',
  'MEDIA_CLASSIFIER_PROVIDER',
  'MEDIA_CLASSIFIER_TIMEOUT_MS',
  'MEDIA_CLASSIFIER_MAX_ATTEMPTS',
  'MEDIA_OCR_PROVIDER',
  'MEDIA_OCR_TIMEOUT_MS',
  'MEDIA_OCR_MAX_ATTEMPTS',
  'PASSWORD_RESET_DELIVERY_ENABLED',
  'PASSWORD_RESET_DELIVERY_PROVIDER',
  'PASSWORD_RESET_DELIVERY_API_KEY',
  'PASSWORD_RESET_FROM_ADDRESS',
  'PASSWORD_RESET_APP_LINK_BASE_URL',
  'PASSWORD_RESET_DELIVERY_TIMEOUT_MS',
  'PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS',
] as const;

const SOCIAL_MEDIA_PRODUCTION_COMPOSE_KEYS = [
  'SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED',
  'SOCIAL_CONTENT_MODERATION_PROVIDER',
  'SOCIAL_CONTENT_MODERATION_BASE_URL',
  'SOCIAL_CONTENT_MODERATION_API_KEY',
  'SOCIAL_CONTENT_MODERATION_MODEL',
  'SOCIAL_CONTENT_MODERATION_TIMEOUT_MS',
  'SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS',
  'SOCIAL_MEDIA_UPLOADS_ENABLED',
  'SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED',
  'SOCIAL_MEDIA_WORKER_CONCURRENCY',
  'PRIVATE_OBJECT_STORAGE_PROVIDER',
  'PRIVATE_OBJECT_STORAGE_ENDPOINT_URL',
  'PRIVATE_OBJECT_STORAGE_REGION',
  'PRIVATE_OBJECT_STORAGE_BUCKET',
  'PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID',
  'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
  'PRIVATE_OBJECT_STORAGE_TIMEOUT_MS',
  'IMMUTABLE_MEDIA_DELIVERY_PROVIDER',
  'IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL',
  'IMMUTABLE_MEDIA_DELIVERY_REGION',
  'IMMUTABLE_MEDIA_DELIVERY_BUCKET',
  'IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL',
  'IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID',
  'IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY',
  'IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS',
  'AMAZON_REKOGNITION_REGION',
  'AMAZON_REKOGNITION_ACCESS_KEY_ID',
  'AMAZON_REKOGNITION_SECRET_ACCESS_KEY',
  'AMAZON_REKOGNITION_SESSION_TOKEN',
  'MEDIA_CLASSIFIER_PROVIDER',
  'MEDIA_CLASSIFIER_TIMEOUT_MS',
  'MEDIA_CLASSIFIER_MAX_ATTEMPTS',
  'MEDIA_OCR_PROVIDER',
  'MEDIA_OCR_TIMEOUT_MS',
  'MEDIA_OCR_MAX_ATTEMPTS',
] as const;

const PROVIDER_SECRET_KEYS = [
  'PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID',
  'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
  'IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID',
  'IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY',
  'AMAZON_REKOGNITION_ACCESS_KEY_ID',
  'AMAZON_REKOGNITION_SECRET_ACCESS_KEY',
  'AMAZON_REKOGNITION_SESSION_TOKEN',
  'PASSWORD_RESET_DELIVERY_API_KEY',
] as const;

const SAFE_DEFAULTS = {
  SOCIAL_MEDIA_UPLOADS_ENABLED: 'false',
  SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: 'false',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 'unavailable',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 'unavailable',
  MEDIA_CLASSIFIER_PROVIDER: 'unavailable',
  MEDIA_OCR_PROVIDER: 'unavailable',
  PASSWORD_RESET_DELIVERY_ENABLED: 'false',
  PASSWORD_RESET_DELIVERY_PROVIDER: 'unavailable',
} as const;

const readRepositoryFile = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

const parseTemplate = (content: string): Map<string, string> => {
  const result = new Map<string, string>();
  for (const line of content.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    if (result.has(key)) throw new Error(`Duplicate environment key: ${key}`);
    result.set(key, trimmed.slice(separator + 1).trim());
  }
  return result;
};

describe('provider deployment environment templates', () => {
  it.each(TEMPLATE_PATHS)(
    '%s contains the complete safe provider matrix',
    (path) => {
      const values = parseTemplate(readRepositoryFile(path));

      for (const key of PROVIDER_ENV_KEYS) {
        expect(values.has(key), `${path} is missing ${key}`).toBe(true);
      }
      for (const [key, expected] of Object.entries(SAFE_DEFAULTS)) {
        expect(values.get(key), `${path} must keep ${key} fail-closed`).toBe(
          expected,
        );
      }
      for (const key of PROVIDER_SECRET_KEYS) {
        expect(values.get(key), `${path} must not contain ${key}`).toBe('');
      }
    },
  );

  it('forwards the complete Social media runtime matrix into production Compose', () => {
    const compose = readRepositoryFile(PRODUCTION_COMPOSE_PATH);

    for (const key of SOCIAL_MEDIA_PRODUCTION_COMPOSE_KEYS) {
      expect(compose, `${PRODUCTION_COMPOSE_PATH} is missing ${key}`).toContain(
        `${key}: \${${key}`,
      );
    }

    expect(compose).toContain(
      'SOCIAL_MEDIA_UPLOADS_ENABLED: ${SOCIAL_MEDIA_UPLOADS_ENABLED:-false}',
    );
    expect(compose).toContain(
      'SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: ${SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED:-false}',
    );
    expect(compose).toContain(
      'IMMUTABLE_MEDIA_DELIVERY_PROVIDER: ${IMMUTABLE_MEDIA_DELIVERY_PROVIDER:-unavailable}',
    );
    expect(compose).toContain(
      'MEDIA_CLASSIFIER_PROVIDER: ${MEDIA_CLASSIFIER_PROVIDER:-unavailable}',
    );
    expect(compose).toContain(
      'MEDIA_OCR_PROVIDER: ${MEDIA_OCR_PROVIDER:-unavailable}',
    );
  });

  it('documents every provider key and keeps staging/production targeting explicit', () => {
    const document = readRepositoryFile(
      'docs/operations/provider-deployment-configuration.md',
    );

    for (const key of PROVIDER_ENV_KEYS) {
      expect(document, `configuration matrix is missing ${key}`).toContain(
        `\`${key}\``,
      );
    }
    expect(document).toContain('staging');
    expect(document).toContain('production');
    expect(document).toContain('explicit target environment');
    expect(document).toContain('Credentials alone do not enable uploads.');
  });

  it('does not introduce credential-shaped provider values', () => {
    for (const path of TEMPLATE_PATHS) {
      const content = readRepositoryFile(path);
      expect(content).not.toMatch(/\bre_[A-Za-z0-9_-]{8,}\b/u);
      expect(content).not.toMatch(/\bAKIA[A-Z0-9]{12,}\b/u);
      expect(content).not.toMatch(/Bearer\s+[A-Za-z0-9._-]+/u);
    }
  });
});
