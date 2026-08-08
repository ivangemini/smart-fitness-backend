import { describe, expect, it } from 'vitest';

import {
  OPERATIONAL_RETENTION_REGISTRY,
  OPERATIONAL_RETENTION_SURFACE_IDS,
} from '../src/privacy/operational-retention-registry.js';

const registryIds = OPERATIONAL_RETENTION_REGISTRY.map((surface) => surface.id);

const getSurface = (id: string) => {
  const surface = OPERATIONAL_RETENTION_REGISTRY.find(
    (entry) => entry.id === id,
  );
  if (!surface) throw new Error(`Missing retention surface: ${id}`);
  return surface;
};

describe('operational retention registry', () => {
  it('covers the approved non-table surface list exactly once', () => {
    expect(registryIds).toEqual(OPERATIONAL_RETENTION_SURFACE_IDS);
    expect(new Set(registryIds).size).toBe(registryIds.length);
  });

  it('keeps unknown retention as an explicit activation blocker', () => {
    for (const surface of OPERATIONAL_RETENTION_REGISTRY) {
      if (surface.retention.kind === 'unset_blocker') {
        expect(surface.activationBlocked, surface.id).toBe(true);
        expect(surface.blocker?.trim(), surface.id).not.toBe('');
      }

      if (!surface.activationBlocked) {
        expect(surface.retention.kind, surface.id).not.toBe('unset_blocker');
        expect(surface.blocker, surface.id).toBeUndefined();
      }
    }
  });

  it('requires bounded metadata, deletion, access and failure evidence', () => {
    for (const surface of OPERATIONAL_RETENTION_REGISTRY) {
      expect(surface.purpose.trim(), surface.id).not.toBe('');
      expect(surface.allowedDataClasses.length, surface.id).toBeGreaterThan(0);
      expect(surface.forbiddenDataClasses.length, surface.id).toBeGreaterThan(
        0,
      );
      expect(surface.accessBoundary.trim(), surface.id).not.toBe('');
      expect(surface.deletionMechanism.trim(), surface.id).not.toBe('');
      expect(surface.failureEvidence.trim(), surface.id).not.toBe('');
      expect(surface.sourceEvidence.length, surface.id).toBeGreaterThan(0);

      if (surface.retention.kind === 'days') {
        expect(Number.isInteger(surface.retention.days), surface.id).toBe(true);
        expect(surface.retention.days, surface.id).toBeGreaterThan(0);
        expect(surface.retention.days, surface.id).toBeLessThanOrEqual(365);
      }
    }
  });

  it('records current source-enforced zero and artifact retention', () => {
    expect(getSurface('support_diagnostic_exports')).toMatchObject({
      retention: { kind: 'zero' },
      activationBlocked: false,
    });
    expect(getSurface('ci_failure_artifacts')).toMatchObject({
      retention: { kind: 'days', days: 3 },
      activationBlocked: false,
    });
    expect(getSurface('release_evidence_artifacts')).toMatchObject({
      retention: { kind: 'days', days: 30 },
      activationBlocked: false,
    });
  });

  it('blocks provider and external evidence retention until contracts exist', () => {
    const blockedIds = [
      'email_delivery_metadata',
      'model_provider_requests',
      'content_moderation_provider_requests',
      'media_classifier_provider_requests',
      'media_ocr_provider_requests',
      'food_provider_cache',
      'review_evidence_exports',
      'incident_response_copies',
    ];

    for (const id of blockedIds) {
      expect(getSurface(id)).toMatchObject({
        retention: { kind: 'unset_blocker' },
        activationBlocked: true,
      });
    }
  });

  it('keeps external byte lifecycle cleanup account-linked and deployment-gated', () => {
    for (const id of [
      'private_media_quarantine',
      'private_media_normalized_masters',
      'media_delivery_derivatives',
      'data_access_export_artifacts',
    ]) {
      expect(getSurface(id)).toMatchObject({
        retention: { kind: 'record_expiry' },
        accountDeletion: 'account_scoped_cleanup_required',
        activationBlocked: true,
      });
    }
  });

  it('records the private export storage and authorization exclusions', () => {
    const surface = getSurface('data_access_export_artifacts');
    expect(surface.allowedDataClasses).toContain('private_user_export_json');
    expect(surface.forbiddenDataClasses).toEqual(
      expect.arrayContaining([
        'public_acl',
        'public_object_url',
        'raw_download_grant_token_persistence',
        'passwords',
        'access_or_refresh_tokens',
        'provider_credentials',
      ]),
    );
    expect(surface.deletionMechanism).toContain('24 hours');
  });

  it('forbids credentials and raw payload retention in provider boundaries', () => {
    for (const id of [
      'model_provider_requests',
      'content_moderation_provider_requests',
      'media_classifier_provider_requests',
      'media_ocr_provider_requests',
    ]) {
      const forbidden = getSurface(id).forbiddenDataClasses.join(' ');
      expect(forbidden, id).toMatch(/credentials/iu);
    }

    expect(
      getSurface('content_moderation_provider_requests').forbiddenDataClasses,
    ).toContain('raw_provider_response_storage');
    expect(
      getSurface('media_ocr_provider_requests').forbiddenDataClasses,
    ).toContain('raw_ocr_text_persistence');
  });
});
