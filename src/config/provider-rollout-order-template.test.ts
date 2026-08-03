import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const TEMPLATE_PATH =
  'deploy/operations/provider-rollout-order.template.json';
const DOCUMENT_PATH = 'docs/operations/provider-rollout-and-rollback.md';
const WORKER_DOCUMENT_PATH = 'docs/operations/social-media-workers.md';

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

const readTemplate = (): JsonObject =>
  requireObject(JSON.parse(readRepositoryFile(TEMPLATE_PATH)), TEMPLATE_PATH);

const requirePhases = (template: JsonObject, key: string): JsonObject[] =>
  requireArray(template[key], key).map((phase, index) =>
    requireObject(phase, `${key}[${index}]`),
  );

const phaseById = (phases: JsonObject[], id: string): JsonObject => {
  const phase = phases.find((candidate) => candidate.id === id);
  if (!phase) throw new Error(`Missing phase ${id}`);
  return phase;
};

const phaseOrder = (phases: JsonObject[], id: string): number => {
  const order = phaseById(phases, id).order;
  if (typeof order !== 'number') throw new Error(`${id} order must be numeric`);
  return order;
};

const collectStrings = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === 'object') {
    return Object.values(value as JsonObject).flatMap(collectStrings);
  }
  return [];
};

describe('provider rollout and rollback order template', () => {
  it('requires explicit targeting, exact SHAs, and external authorization', () => {
    const template = readTemplate();
    const authorization = child(template, 'authorization');
    const initialState = child(template, 'initialState');

    expect(template.schemaVersion).toBe(
      'smart-fitness.provider-rollout-order.v1',
    );
    expect(template.templateStatus).toBe('source_prepared_not_executed');
    expect(template.targetEnvironment).toBe(
      '__REQUIRED_STAGING_OR_PRODUCTION__',
    );
    expect(template.changeId).toBe('__REQUIRED_CHANGE_OR_RELEASE_ID__');
    expect(template.exactBackendSha).toBe(
      '__REQUIRED_EXACT_GREEN_BACKEND_SHA__',
    );
    expect(template.exactMobileSha).toBe(
      '__REQUIRED_EXACT_GREEN_MOBILE_SHA__',
    );

    expect(authorization.executionAuthorizedByTemplate).toBe(false);
    expect(
      authorization.explicitEnvironmentConfirmationRequiredAtEveryMutation,
    ).toBe(true);
    expect(authorization.stagingRehearsalRequiredBeforeProduction).toBe(true);
    expect(authorization.separateApprovalRequiredForProduction).toBe(true);
    expect(authorization.secretsMayBePrintedOrPersisted).toBe(false);

    expect(initialState.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(initialState.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
    expect(initialState.workerSchedulesEnabled).toBe(false);
    expect(initialState.workerSentinelPresent).toBe(false);
  });

  it('locks the preflight through verification rollout sequence', () => {
    const phases = requirePhases(readTemplate(), 'rolloutPhases');

    expect(phases.map((phase) => phase.id)).toEqual([
      'preflight',
      'migration_approval',
      'migrations',
      'backend_rollout',
      'worker_readiness',
      'worker_startup',
      'pre_enablement_verification',
      'capability_enablement',
      'post_enablement_verification',
    ]);
    expect(phases.map((phase) => phase.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(
      phases.every((phase) => phase.mutationAllowedByTemplate === false),
    ).toBe(true);

    expect(phaseOrder(phases, 'migrations')).toBeLessThan(
      phaseOrder(phases, 'backend_rollout'),
    );
    expect(phaseOrder(phases, 'backend_rollout')).toBeLessThan(
      phaseOrder(phases, 'worker_startup'),
    );
    expect(phaseOrder(phases, 'worker_startup')).toBeLessThan(
      phaseOrder(phases, 'capability_enablement'),
    );
    expect(phaseOrder(phases, 'pre_enablement_verification')).toBeLessThan(
      phaseOrder(phases, 'capability_enablement'),
    );

    const backendState = child(
      phaseById(phases, 'backend_rollout'),
      'requiredState',
    );
    expect(backendState.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(backendState.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
  });

  it('uses recovery-first worker startup and one-at-a-time enablement', () => {
    const phases = requirePhases(readTemplate(), 'rolloutPhases');
    const workerStartup = phaseById(phases, 'worker_startup');
    const enablement = phaseById(phases, 'capability_enablement');

    expect(requireStringArray(workerStartup.startupOrder, 'startupOrder')).toEqual([
      'upload_expiry_one_shot',
      'cleanup_one_shot',
      'delivery_recovery_one_shot',
      'moderation_recovery_one_shot',
      'moderation_processing',
      'derivative_delivery_processing',
    ]);
    expect(requireStringArray(enablement.rules, 'enablement rules')).toContain(
      'enable_one_capability_at_a_time',
    );
    expect(
      requireStringArray(enablement.enablementOrder, 'enablementOrder'),
    ).toEqual(['password_reset_delivery', 'managed_media_uploads']);
  });

  it('blocks enablement until each capability has complete evidence', () => {
    const template = readTemplate();
    const gates = child(template, 'capabilityGates');
    const passwordReset = requireStringArray(
      gates.password_reset_delivery,
      'password reset gates',
    );
    const managedMedia = requireStringArray(
      gates.managed_media_uploads,
      'managed media gates',
    );

    expect(passwordReset).toEqual(
      expect.arrayContaining([
        'resend_sender_verified',
        'owned_https_reset_route_ready',
        'apple_and_android_association_files_ready',
        'real_non_production_delivery_evidence',
        'expiry_replay_and_session_revocation_evidence',
        'rollback_owner_present',
      ]),
    );
    expect(managedMedia).toEqual(
      expect.arrayContaining([
        'private_storage_ready',
        'immutable_delivery_ready',
        'classifier_ready',
        'ocr_ready',
        'all_worker_operations_ready',
        'authorized_end_to_end_smoke_evidence',
        'deletion_and_cleanup_evidence',
        'rollback_owner_present',
      ]),
    );
  });

  it('disables capabilities before worker and code rollback', () => {
    const template = readTemplate();
    const phases = requirePhases(template, 'rollbackPhases');

    expect(phases.map((phase) => phase.id)).toEqual([
      'freeze_and_assess',
      'disable_capabilities',
      'stop_worker_scheduling',
      'preserve_state_and_evidence',
      'backend_code_rollback',
      'credential_or_provider_response',
      'rollback_verification',
    ]);
    expect(phases.map((phase) => phase.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(phaseOrder(phases, 'disable_capabilities')).toBeLessThan(
      phaseOrder(phases, 'stop_worker_scheduling'),
    );
    expect(phaseOrder(phases, 'stop_worker_scheduling')).toBeLessThan(
      phaseOrder(phases, 'backend_code_rollback'),
    );
    expect(phaseOrder(phases, 'preserve_state_and_evidence')).toBeLessThan(
      phaseOrder(phases, 'credential_or_provider_response'),
    );

    const disabledState = child(
      phaseById(phases, 'disable_capabilities'),
      'requiredState',
    );
    expect(disabledState.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(false);
    expect(disabledState.PASSWORD_RESET_DELIVERY_ENABLED).toBe(false);
  });

  it('prohibits destructive schema and data rollback', () => {
    const template = readTemplate();
    const migrationPolicy = child(template, 'migrationPolicy');
    const rollback = phaseById(
      requirePhases(template, 'rollbackPhases'),
      'backend_code_rollback',
    );
    const preserve = phaseById(
      requirePhases(template, 'rollbackPhases'),
      'preserve_state_and_evidence',
    );

    expect(migrationPolicy.forwardCompatibleByDefault).toBe(true);
    expect(migrationPolicy.automaticDownMigrationAllowed).toBe(false);
    expect(migrationPolicy.destructiveRollbackAllowed).toBe(false);
    expect(migrationPolicy.codeRollbackRequiresSchemaCompatibility).toBe(true);
    expect(migrationPolicy.dataDeletionIsNotARollbackMechanism).toBe(true);
    expect(requireStringArray(rollback.rules, 'rollback rules')).toEqual(
      expect.arrayContaining([
        'automatic_migration_rollback_prohibited',
        'destructive_down_migration_prohibited',
      ]),
    );
    expect(requireStringArray(preserve.rules, 'preservation rules')).toEqual(
      expect.arrayContaining([
        'do_not_delete_media_or_database_rows',
        'do_not_remove_legal_holds',
        'do_not_purge_audit_history',
      ]),
    );
  });

  it('keeps the template secret-free and evidence privacy-safe', () => {
    const content = readRepositoryFile(TEMPLATE_PATH);
    const template = readTemplate();
    const evidence = child(template, 'evidencePolicy');
    const strings = collectStrings(template);

    expect(content).toMatch(/__[A-Z0-9_]+__/u);
    expect(content).not.toMatch(/\bAKIA[A-Z0-9]{12,}\b/u);
    expect(content).not.toMatch(/\bre_[A-Za-z0-9_-]{8,}\b/u);
    expect(content).not.toMatch(/BEGIN (?:RSA |EC )?PRIVATE KEY/u);
    expect(strings.some((value) => /^https?:\/\//u.test(value))).toBe(false);
    expect(strings.some((value) => value.includes('localhost'))).toBe(false);
    expect(evidence.userContentAllowed).toBe(false);
    expect(evidence.providerPayloadsAllowed).toBe(false);
    expect(evidence.credentialsAllowed).toBe(false);
    expect(evidence.signedUrlsAllowed).toBe(false);
    expect(evidence.rawIdentifiersAllowed).toBe(false);
    expect(evidence.aggregateBoundedEvidenceOnly).toBe(true);
  });

  it('documents staging, production, command, and rollback boundaries', () => {
    const document = readRepositoryFile(DOCUMENT_PATH);
    const workerDocument = readRepositoryFile(WORKER_DOCUMENT_PATH);

    expect(document).toContain(`\`${TEMPLATE_PATH}\``);
    expect(document).toContain('target is explicitly `staging`');
    expect(document).toContain('target `production`');
    expect(document).toContain('SOCIAL_MEDIA_UPLOADS_ENABLED=false');
    expect(document).toContain('PASSWORD_RESET_DELIVERY_ENABLED=false');
    expect(document).toContain('npm run social:media-worker-readiness');
    expect(document).toContain('npm run db:migrate');
    expect(document).toContain('npm run start:production');
    expect(document).toContain(
      'Never use `npm run start:production` as a preflight check',
    );
    expect(document).toContain('/etc/smart-fitness/workers.enabled');
    expect(document).toContain('Enable in this order');
    expect(document).toContain('Disable product capabilities');
    expect(document).toContain(
      'Automatic migration rollback and destructive down migration are prohibited',
    );
    expect(document).toContain('Source completion does not imply');

    for (const phrase of [
      'upload expiry',
      'cleanup',
      'delivery recovery',
      'moderation recovery',
      'moderation processing',
      'derivative delivery processing',
    ]) {
      expect(workerDocument.toLowerCase()).toContain(phrase);
    }

    expect(document).not.toMatch(/docker compose down -v/u);
    expect(document).not.toMatch(/terraform\s+apply/u);
    expect(document).not.toMatch(/drizzle-kit\s+drop/u);
    expect(document).not.toMatch(/rm\s+-rf/u);
  });
});
