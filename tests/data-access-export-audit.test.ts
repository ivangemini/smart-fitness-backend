import { describe, expect, it } from 'vitest';

import {
  createDataAccessExportAuditMetadata,
  createDataAccessExportRequestIdentity,
  normalizeDataAccessExportIdempotencyKey,
  resolveDataAccessExportReplay,
} from '../src/privacy/data-access-export-audit.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  type DataAccessExportPreparationRequest,
} from '../src/privacy/data-access-export-preparation.js';

const request = (
  surfaceIds: DataAccessExportPreparationRequest['surfaceIds'],
): DataAccessExportPreparationRequest => ({
  schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  format: 'json_v1',
  surfaceIds,
});

const profileAndProgress = request([
  'profile_and_account_metadata',
  'progress_measurements_and_weight',
]);

describe('data access export audit and idempotency contract', () => {
  it('fingerprints equivalent surface selections canonically', () => {
    const first = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
    });
    const reversed = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: request([
        'progress_measurements_and_weight',
        'profile_and_account_metadata',
      ]),
    });

    expect(first).not.toBeNull();
    expect(reversed).not.toBeNull();
    expect(first?.canonicalSurfaceIds).toEqual([
      'profile_and_account_metadata',
      'progress_measurements_and_weight',
    ]);
    expect(reversed?.canonicalSurfaceIds).toEqual(first?.canonicalSurfaceIds);
    expect(reversed?.requestFingerprint).toBe(first?.requestFingerprint);
    expect(first?.idempotencyKeyHash).toBeNull();
  });

  it('hashes explicit idempotency keys in an account-scoped namespace', () => {
    const rawKey = 'export-retry-0001';
    const first = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
      idempotencyKey: ` ${rawKey} `,
    });
    const sameOwner = createDataAccessExportRequestIdentity({
      userId: ' user-123 ',
      request: profileAndProgress,
      idempotencyKey: rawKey,
    });
    const otherOwner = createDataAccessExportRequestIdentity({
      userId: 'user-456',
      request: profileAndProgress,
      idempotencyKey: rawKey,
    });

    expect(first?.idempotencyKeyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first?.idempotencyKeyHash).toBe(sameOwner?.idempotencyKeyHash);
    expect(first?.idempotencyKeyHash).not.toBe(otherOwner?.idempotencyKeyHash);
    expect(JSON.stringify(first)).not.toContain(rawKey);
  });

  it('rejects malformed explicit idempotency keys instead of silently downgrading them', () => {
    for (const value of [
      '',
      'short',
      'contains space',
      'x'.repeat(129),
      'ключ-экспорта',
    ]) {
      expect(normalizeDataAccessExportIdempotencyKey(value), value).toBeNull();
      expect(
        createDataAccessExportRequestIdentity({
          userId: 'user-123',
          request: profileAndProgress,
          idempotencyKey: value,
        }),
        value,
      ).toBeNull();
    }

    expect(normalizeDataAccessExportIdempotencyKey(undefined)).toBeNull();
    expect(normalizeDataAccessExportIdempotencyKey(null)).toBeNull();
  });

  it('replays a committed request reference after response loss when key and fingerprint match', () => {
    const current = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
      idempotencyKey: 'export-retry-0001',
    });
    expect(current).not.toBeNull();
    if (!current?.idempotencyKeyHash) return;

    expect(
      resolveDataAccessExportReplay({
        current,
        userId: 'user-123',
        existing: {
          userId: 'user-123',
          requestReference: 'export-request-abc',
          requestFingerprint: current.requestFingerprint,
          idempotencyKeyHash: current.idempotencyKeyHash,
        },
      }),
    ).toEqual({
      status: 'replay',
      requestReference: 'export-request-abc',
    });
  });

  it('returns a deterministic conflict when the same key is reused for a different request', () => {
    const current = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
      idempotencyKey: 'export-retry-0001',
    });
    const different = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: request(['profile_and_account_metadata']),
      idempotencyKey: 'export-retry-0001',
    });
    expect(current).not.toBeNull();
    expect(different).not.toBeNull();
    if (!current?.idempotencyKeyHash || !different) return;

    expect(
      resolveDataAccessExportReplay({
        current,
        userId: 'user-123',
        existing: {
          userId: 'user-123',
          requestReference: 'export-request-abc',
          requestFingerprint: different.requestFingerprint,
          idempotencyKeyHash: current.idempotencyKeyHash,
        },
      }),
    ).toEqual({
      status: 'conflict',
      code: 'idempotency_key_reused',
    });
  });

  it('fails closed when an existing keyed audit identity crosses account scope', () => {
    const current = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
      idempotencyKey: 'export-retry-0001',
    });
    expect(current).not.toBeNull();
    if (!current?.idempotencyKeyHash) return;

    expect(
      resolveDataAccessExportReplay({
        current,
        userId: 'user-123',
        existing: {
          userId: 'user-456',
          requestReference: 'export-request-abc',
          requestFingerprint: current.requestFingerprint,
          idempotencyKeyHash: current.idempotencyKeyHash,
        },
      }),
    ).toEqual({
      status: 'blocked',
      code: 'audit_identity_mismatch',
    });
  });

  it('does not deduplicate requests that do not provide an explicit idempotency key', () => {
    const current = createDataAccessExportRequestIdentity({
      userId: 'user-123',
      request: profileAndProgress,
    });
    expect(current).not.toBeNull();
    if (!current) return;

    expect(
      resolveDataAccessExportReplay({
        current,
        userId: 'user-123',
        existing: null,
      }),
    ).toEqual({ status: 'new_request' });
  });

  it('builds bounded audit metadata without reusable authorization or raw idempotency material', () => {
    const metadata = createDataAccessExportAuditMetadata({
      userId: ' user-123 ',
      requestReference: ' export-request-abc ',
      request: profileAndProgress,
      idempotencyKey: 'export-retry-0001',
      identityReverifiedAt: new Date('2026-08-08T09:00:00.000Z'),
      createdAt: new Date('2026-08-08T09:00:01.000Z'),
    });

    expect(metadata).toMatchObject({
      auditSchemaVersion: 1,
      preparationSchemaVersion: 1,
      format: 'json_v1',
      userId: 'user-123',
      requestReference: 'export-request-abc',
      reusableAuthorizationStored: false,
    });
    expect(metadata?.idempotencyKeyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(metadata)).not.toContain('export-retry-0001');
    expect(JSON.stringify(metadata)).not.toContain('password');
  });

  it('rejects invalid owner/reference/timestamp metadata before persistence', () => {
    const base = {
      userId: 'user-123',
      requestReference: 'export-request-abc',
      request: profileAndProgress,
      identityReverifiedAt: new Date('2026-08-08T09:00:00.000Z'),
      createdAt: new Date('2026-08-08T09:00:01.000Z'),
    };

    expect(
      createDataAccessExportAuditMetadata({ ...base, userId: '   ' }),
    ).toBeNull();
    expect(
      createDataAccessExportAuditMetadata({
        ...base,
        requestReference: ' '.repeat(10),
      }),
    ).toBeNull();
    expect(
      createDataAccessExportAuditMetadata({
        ...base,
        identityReverifiedAt: new Date('2026-08-08T09:00:02.000Z'),
      }),
    ).toBeNull();
  });
});
