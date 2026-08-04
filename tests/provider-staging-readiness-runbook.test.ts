import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const root = process.cwd();
const runbookPath = path.join(
  root,
  'docs/operations/provider-staging-readiness-runbook.md',
);

const referencedDocuments = [
  'docs/operations/staging-smoke-runner.md',
  'docs/operations/staging-auth-smoke-scenario.md',
  'docs/operations/staging-managed-media-smoke-scenario.md',
  'docs/operations/staging-managed-media-cli.md',
  'docs/operations/staging-managed-media-delivery-observation.md',
  'docs/operations/staging-managed-media-upload-expiry.md',
  'docs/operations/staging-managed-media-cleanup-evidence.md',
  'docs/operations/staging-managed-media-worker-order-composition.md',
  'docs/operations/staging-password-reset-composition.md',
] as const;

const orderedWorkerOperations = [
  'upload expiry',
  'cleanup',
  'delivery recovery',
  'moderation recovery',
  'moderation processing',
  'delivery processing',
] as const;

const forbiddenActivationText = [
  'systemctl enable',
  'systemctl start',
  'docker compose up',
  'eas update',
  'eas build',
  'kubectl apply',
  'terraform apply',
  'PASSWORD_RESET_ENABLED=true',
  'SOCIAL_MEDIA_UPLOADS_ENABLED=true',
] as const;

describe('provider staging readiness runbook', () => {
  it('references every source-prepared scenario document', async () => {
    const runbook = await readFile(runbookPath, 'utf8');

    for (const document of referencedDocuments) {
      expect(runbook).toContain(`\`${document}\``);
      await expect(access(path.join(root, document))).resolves.toBeUndefined();
    }
  });

  it('records the exact recovery-first worker order', async () => {
    const runbook = (await readFile(runbookPath, 'utf8')).toLowerCase();
    const orderLine = runbook
      .split('\n')
      .find((line) => line.includes('recovery-first worker-order composition'));

    expect(orderLine).toBeDefined();
    let previousIndex = -1;
    for (const operation of orderedWorkerOperations) {
      const index = orderLine!.indexOf(operation);
      expect(index).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }
  });

  it('requires disabled capabilities before and after evidence', async () => {
    const runbook = await readFile(runbookPath, 'utf8');

    expect(runbook).toContain(
      'all released provider-backed product capabilities disabled',
    );
    expect(runbook).toContain(
      'recheck `/v1/capabilities` and prove every provider-backed product capability remains disabled',
    );
    expect(runbook).toContain(
      'A public provider-backed capability is enabled before or after a scenario',
    );
  });

  it('keeps execution authorization-gated and evidence create-only', async () => {
    const runbook = await readFile(runbookPath, 'utf8');

    expect(runbook).toContain(
      'A real run requires a separate direct instruction naming the isolated non-production environment',
    );
    expect(runbook).toContain('create-only evidence destination');
    expect(runbook).toContain(
      'require new authorization and a new change ID before another external attempt',
    );
    expect(runbook).toContain(
      'Operational staging readiness is not complete until an explicitly authorized real run',
    );
  });

  it('documents secret-safe failure containment and cleanup', async () => {
    const runbook = await readFile(runbookPath, 'utf8');

    expect(runbook).toContain(
      'preserve the first aggregate failure stage without serializing the raw error',
    );
    expect(runbook).toContain(
      'invoke only the bounded exact-owner or namespace-scoped cleanup path',
    );
    expect(runbook).toContain(
      'do not start continuous workers to repair a one-shot evidence run',
    );
    expect(runbook).toContain(
      'emails, passwords, access/refresh/reset tokens, signed scope, or full idempotency keys',
    );
  });

  it('contains no deployment or capability-activation commands', async () => {
    const runbook = await readFile(runbookPath, 'utf8');

    for (const forbidden of forbiddenActivationText) {
      expect(runbook).not.toContain(forbidden);
    }
  });
});
