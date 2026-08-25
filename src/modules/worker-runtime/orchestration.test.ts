import { describe, expect, it } from 'vitest';

import type { ProviderConfigurationSummary } from '../../app/provider-runtime.js';
import { buildProviderCapability } from '../capabilities/index.js';
import {
  buildWorkerOrchestrationManifest,
  deriveWorkerReadinessState,
  workerOrchestrationManifestSchema,
} from './orchestration.js';

const capability = (input: { configured: boolean; ready: boolean }) =>
  buildProviderCapability({
    sourceSupported: true,
    configured: input.configured,
    ready: input.ready,
    enabled: false,
  });

const summary = (input?: {
  storage?: { configured: boolean; ready: boolean };
  delivery?: { configured: boolean; ready: boolean };
  classifier?: { configured: boolean; ready: boolean };
  ocr?: { configured: boolean; ready: boolean };
}): ProviderConfigurationSummary => ({
  schemaVersion: 1,
  privateObjectStorage: capability(
    input?.storage ?? { configured: true, ready: true },
  ),
  immutableMediaDelivery: capability(
    input?.delivery ?? { configured: true, ready: true },
  ),
  mediaClassifier: capability(
    input?.classifier ?? { configured: true, ready: true },
  ),
  ocr: capability(input?.ocr ?? { configured: true, ready: true }),
  passwordResetDelivery: capability({ configured: false, ready: false }),
});

describe('worker orchestration manifest', () => {
  it('maps provider readiness into exact operation dependencies', () => {
    const manifest = buildWorkerOrchestrationManifest(
      summary({
        storage: { configured: true, ready: true },
        delivery: { configured: true, ready: false },
        classifier: { configured: false, ready: false },
        ocr: { configured: true, ready: true },
      }),
    );

    expect(manifest.cleanup.state).toBe('temporarily_unavailable');
    expect(manifest.deliveryProcess.state).toBe('temporarily_unavailable');
    expect(manifest.deliveryRecovery.state).toBe('temporarily_unavailable');
    expect(manifest.moderationProcess.state).toBe('configuration_required');
    expect(manifest.moderationRecovery.state).toBe('configuration_required');
    expect(manifest.uploadExpiry.state).toBe('ready');
  });

  it('treats storage-backed manual review moderation as ready without automatic providers', () => {
    const manifest = buildWorkerOrchestrationManifest(
      summary({
        storage: { configured: true, ready: true },
        delivery: { configured: true, ready: true },
        classifier: { configured: false, ready: false },
        ocr: { configured: false, ready: false },
      }),
      { manualReviewEnabled: true },
    );

    expect(manifest.moderationProcess.state).toBe('ready');
    expect(manifest.moderationRecovery.state).toBe('ready');
    expect(manifest.deliveryProcess.state).toBe('ready');
  });

  it('still requires private storage for manual review moderation', () => {
    const manifest = buildWorkerOrchestrationManifest(
      summary({
        storage: { configured: false, ready: false },
        classifier: { configured: false, ready: false },
        ocr: { configured: false, ready: false },
      }),
      { manualReviewEnabled: true },
    );

    expect(manifest.moderationProcess.state).toBe('configuration_required');
    expect(manifest.moderationRecovery.state).toBe('configuration_required');
  });

  it('publishes bounded retry ownership and lease decisions', () => {
    const manifest = buildWorkerOrchestrationManifest(summary());

    expect(manifest.cleanup).toMatchObject({
      retryOwner: 'cleanup_claim_replay',
      processFailureAction: 'exit',
      minimumRestartBackoffSeconds: 30,
      leaseMode: 'existing_bounded_lease',
      heartbeatRequired: false,
      activationRequired: true,
    });
    expect(manifest.moderationProcess.retryOwner).toBe(
      'moderation_provider_runner',
    );
    expect(manifest.deliveryRecovery.leaseMode).toBe('none');
    expect(manifest.uploadExpiry.retryOwner).toBe('upload_expiry_replay');
  });

  it('derives bounded readiness states', () => {
    expect(
      deriveWorkerReadinessState({ configured: false, ready: false }),
    ).toBe('configuration_required');
    expect(deriveWorkerReadinessState({ configured: true, ready: false })).toBe(
      'temporarily_unavailable',
    );
    expect(deriveWorkerReadinessState({ configured: true, ready: true })).toBe(
      'ready',
    );
  });

  it('rejects unknown keys and inconsistent readiness', () => {
    const manifest = buildWorkerOrchestrationManifest(summary());
    expect(() =>
      workerOrchestrationManifestSchema.parse({
        ...manifest,
        providerName: 'must-not-be-exposed',
      }),
    ).toThrow();
    expect(() =>
      workerOrchestrationManifestSchema.parse({
        ...manifest,
        cleanup: {
          ...manifest.cleanup,
          configured: false,
          ready: true,
        },
      }),
    ).toThrow();
  });

  it('contains no provider identity, endpoint, secret, or user data', () => {
    const serialized = JSON.stringify(
      buildWorkerOrchestrationManifest(summary()),
    );

    expect(serialized).not.toMatch(
      /providerName|endpoint|bucket|region|secret|apiKey|userId|assetId|objectKey|email|token/u,
    );
  });
});
