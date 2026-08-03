import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SENDER_TEMPLATE =
  'deploy/associations/password-reset-sender-domain.template.json';
const APPLE_TEMPLATE =
  'deploy/associations/apple-app-site-association.template.json';
const ANDROID_TEMPLATE = 'deploy/associations/assetlinks.template.json';
const DOCUMENT_PATH = 'docs/operations/password-reset-domain-association.md';
const RESET_PATH = '/auth/reset-password';
const APPLICATION_ID = 'com.dzahard28.smartfitnessapp';

type JsonObject = Record<string, unknown>;

const readRepositoryFile = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

const requireObject = (value: unknown, label: string): JsonObject => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as JsonObject;
};

const requireArray = (value: unknown, label: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value;
};

const requireStringArray = (value: unknown, label: string): string[] => {
  const array = requireArray(value, label);
  if (array.some((entry) => typeof entry !== 'string')) {
    throw new Error(`${label} must contain strings`);
  }
  return array as string[];
};

const child = (parent: JsonObject, key: string): JsonObject =>
  requireObject(parent[key], key);

const readObject = (path: string): JsonObject =>
  requireObject(JSON.parse(readRepositoryFile(path)), path);

const collectStrings = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === 'object') {
    return Object.values(value as JsonObject).flatMap(collectStrings);
  }
  return [];
};

const expectPlaceholderOnly = (path: string): void => {
  const content = readRepositoryFile(path);
  expect(content).toMatch(/__[A-Z0-9_]+__/u);
  expect(content).not.toMatch(/\bAKIA[A-Z0-9]{12,}\b/u);
  expect(content).not.toMatch(/\bre_[A-Za-z0-9_-]{8,}\b/u);
  expect(content).not.toMatch(/\b\d{12}\b/u);
  expect(content).not.toMatch(/arn:(?:aws|aws-cn|aws-us-gov):/u);
  expect(content).not.toMatch(/BEGIN (?:RSA |EC )?PRIVATE KEY/u);
};

describe('password reset domain association templates', () => {
  it('defines the exact Resend sender-domain record classes', () => {
    const template = readObject(SENDER_TEMPLATE);
    const records = requireArray(
      template.requiredDnsRecords,
      'requiredDnsRecords',
    ).map((record, index) => requireObject(record, `record ${index}`));

    expect(template.schemaVersion).toBe(
      'smart-fitness.password-reset-sender-domain.v1',
    );
    expect(template.templateStatus).toBe('source_prepared_not_applied');
    expect(template.targetEnvironment).toBe(
      '__REQUIRED_STAGING_OR_PRODUCTION__',
    );
    expect(template.provider).toBe('resend');
    expect(records.map((record) => record.purpose)).toEqual([
      'dkim',
      'spf',
      'bounce_and_complaint_feedback',
    ]);
    expect(records.map((record) => record.type)).toEqual(['TXT', 'TXT', 'MX']);
    expect(
      records.every(
        (record) => record.sourceOfTruth === 'resend_domain_records',
      ),
    ).toBe(true);
    expect(records[2]?.priority).toBe('__RESEND_GENERATED_MX_PRIORITY__');

    const provider = child(template, 'providerConfiguration');
    expect(provider.openTrackingEnabled).toBe(false);
    expect(provider.clickTrackingEnabled).toBe(false);
    expect(provider.apiKeyStoredOutsideRepository).toBe(true);

    const verification = child(template, 'verification');
    expect(verification.allProviderGeneratedValuesMustMatchExactly).toBe(true);
    expect(verification.verifiedStatusRequiredBeforeEnablement).toBe(true);
    expect(verification.crossEnvironmentRecordReuseForbidden).toBe(true);
    expect(verification.dnsMutationRequiresExplicitAuthorization).toBe(true);

    const callbacks = child(template, 'callbacks');
    expect(callbacks.requiredForCurrentSendOnlyPasswordResetContract).toBe(
      false,
    );
    expect(callbacks.registrationAllowedByThisTemplate).toBe(false);
    expect(callbacks.futureWebhookRequiresSeparateAuthenticatedContract).toBe(
      true,
    );
    expectPlaceholderOnly(SENDER_TEMPLATE);
  });

  it('scopes Apple association to the exact reset route and app ID', () => {
    const template = readObject(APPLE_TEMPLATE);
    const applinks = child(template, 'applinks');
    const details = requireArray(applinks.details, 'Apple details');
    expect(details).toHaveLength(1);

    const detail = requireObject(details[0], 'Apple detail');
    expect(requireStringArray(detail.appIDs, 'Apple appIDs')).toEqual([
      `__REQUIRED_APPLE_TEAM_ID__.${APPLICATION_ID}`,
    ]);
    const components = requireArray(detail.components, 'Apple components');
    expect(components).toHaveLength(1);
    const component = requireObject(components[0], 'Apple component');
    expect(component['/']).toBe(RESET_PATH);
    expect(component.exclude).not.toBe(true);
    expect(JSON.stringify(template)).not.toContain('/*');
    expect(JSON.stringify(template)).not.toContain('/auth/*');
    expectPlaceholderOnly(APPLE_TEMPLATE);
  });

  it('scopes Android association to the release app and exact route', () => {
    const statements = requireArray(
      JSON.parse(readRepositoryFile(ANDROID_TEMPLATE)),
      'Android statements',
    );
    expect(statements).toHaveLength(1);

    const statement = requireObject(statements[0], 'Android statement');
    expect(requireStringArray(statement.relation, 'Android relation')).toEqual([
      'delegate_permission/common.handle_all_urls',
    ]);
    const target = child(statement, 'target');
    expect(target.namespace).toBe('android_app');
    expect(target.package_name).toBe(APPLICATION_ID);
    expect(
      requireStringArray(
        target.sha256_cert_fingerprints,
        'Android fingerprints',
      ),
    ).toEqual(['__REQUIRED_ANDROID_RELEASE_SIGNING_SHA256_FINGERPRINT__']);

    const relationExtensions = child(statement, 'relation_extensions');
    const handling = child(
      relationExtensions,
      'delegate_permission/common.handle_all_urls',
    );
    const components = requireArray(
      handling.dynamic_app_link_components,
      'dynamic app-link components',
    ).map((component, index) =>
      requireObject(component, `dynamic component ${index}`),
    );
    expect(components).toEqual([
      { '/': RESET_PATH },
      { '/': '*', exclude: true },
    ]);
    expectPlaceholderOnly(ANDROID_TEMPLATE);
  });

  it('keeps templates free of tokens, credentials, and real infrastructure', () => {
    for (const path of [SENDER_TEMPLATE, APPLE_TEMPLATE, ANDROID_TEMPLATE]) {
      const strings = collectStrings(JSON.parse(readRepositoryFile(path)));
      expect(strings).not.toContain('token');
      expect(strings.some((value) => value.includes('localhost'))).toBe(false);
      expect(strings.some((value) => value.includes('127.0.0.1'))).toBe(false);
      expect(strings.some((value) => /^https?:\/\//u.test(value))).toBe(false);
    }
  });

  it('documents hosting, environment, callback, and activation gates', () => {
    const document = readRepositoryFile(DOCUMENT_PATH);

    for (const path of [SENDER_TEMPLATE, APPLE_TEMPLATE, ANDROID_TEMPLATE]) {
      expect(document).toContain(`\`${path}\``);
    }
    expect(document).toContain('PASSWORD_RESET_APP_LINK_BASE_URL');
    expect(document).toContain(RESET_PATH);
    expect(document).toContain(APPLICATION_ID);
    expect(document).toContain('/.well-known/apple-app-site-association');
    expect(document).toContain('/.well-known/assetlinks.json');
    expect(document).toContain('no redirect');
    expect(document).toContain(
      'current password-reset integration is send-only',
    );
    expect(document).toContain('no callback URL');
    expect(document).toContain('staging');
    expect(document).toContain('production');
    expect(document).toContain('Source completion does not imply');
    expect(document).not.toMatch(/terraform\s+apply/u);
    expect(document).not.toMatch(/resend\.domains\.(?:create|verify)/u);
  });
});
