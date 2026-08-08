import { describe, expect, it, vi } from 'vitest';

import {
  recordPreparedDataAccessExport,
  type DataAccessExportAuditPersister,
} from '../src/privacy/data-access-export-audit-integration.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  type DataAccessExportPreparationRequest,
} from '../src/privacy/data-access-export-preparation.js';

const request: DataAccessExportPreparationRequest = {
  schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  format: 'json_v1',
  surfaceIds: [
    'profile_and_account_metadata',
    'progress_measurements_and_weight',
  ],
};

const reverifiedAt = new Date('2026-08-08T10:15:00.000Z');
const createdAt = new Date('2026-08-08T10:15:01.000Z');

describe('prepared data-access export audit integration', () => {
  it('persists bounded metadata and returns the committed request reference', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => ({
      status: 'created',
      requestReference: 'export-request-route-001',
    }));

    const result = await recordPreparedDataAccessExport({
      userId: 'user-123',
      request,
      identityReverifiedAt: reverifiedAt,
      idempotencyKey: 'retry-key-route-0001',
      persist,
      now: () => createdAt,
      createRequestReference: () => 'export-request-route-001',
    });

    expect(result).toEqual({
      status: 'recorded',
      replayed: false,
      requestReference: 'export-request-route-001',
    });
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        requestReference: 'export-request-route-001',
        canonicalSurfaceIds: request.surfaceIds,
        createdAt: createdAt.toISOString(),
        identityReverifiedAt: reverifiedAt.toISOString(),
        reusableAuthorizationStored: false,
      }),
    );

    const serialized = JSON.stringify(persist.mock.calls[0]?.[0]);
    expect(serialized).not.toContain('retry-key-route-0001');
    expect(serialized).not.toContain('password');
  });

  it('uses the persistence-owned request reference on idempotent replay', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => ({
      status: 'replay',
      requestReference: 'export-authoritative-existing-reference',
    }));

    const result = await recordPreparedDataAccessExport({
      userId: 'user-123',
      request,
      identityReverifiedAt: reverifiedAt,
      idempotencyKey: 'retry-key-route-0002',
      persist,
      now: () => createdAt,
      createRequestReference: () => 'export-fresh-non-authoritative-reference',
    });

    expect(result).toEqual({
      status: 'recorded',
      replayed: true,
      requestReference: 'export-authoritative-existing-reference',
    });
    expect(JSON.stringify(result)).not.toContain(
      'export-fresh-non-authoritative-reference',
    );
  });

  it('fails closed when persistence returns a blank request reference', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => ({
      status: 'replay',
      requestReference: '   ',
    }));

    await expect(
      recordPreparedDataAccessExport({
        userId: 'user-123',
        request,
        identityReverifiedAt: reverifiedAt,
        persist,
        now: () => createdAt,
        createRequestReference: () => 'export-request-route-blank',
      }),
    ).resolves.toEqual({
      status: 'unavailable',
      code: 'audit_unavailable',
    });
  });

  it('maps same-key different-request conflicts deterministically', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => ({
      status: 'conflict',
      code: 'idempotency_key_reused',
    }));

    await expect(
      recordPreparedDataAccessExport({
        userId: 'user-123',
        request,
        identityReverifiedAt: reverifiedAt,
        idempotencyKey: 'retry-key-route-0003',
        persist,
        now: () => createdAt,
        createRequestReference: () => 'export-request-route-003',
      }),
    ).resolves.toEqual({
      status: 'conflict',
      code: 'idempotency_key_reused',
    });
  });

  it('fails closed when persistence throws', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => {
      throw new Error('database details must not escape');
    });

    await expect(
      recordPreparedDataAccessExport({
        userId: 'user-123',
        request,
        identityReverifiedAt: reverifiedAt,
        persist,
        now: () => createdAt,
        createRequestReference: () => 'export-request-route-004',
      }),
    ).resolves.toEqual({
      status: 'unavailable',
      code: 'audit_unavailable',
    });
  });

  it('fails closed before persistence if audit metadata cannot satisfy chronology', async () => {
    const persist = vi.fn<DataAccessExportAuditPersister>(async () => ({
      status: 'created',
      requestReference: 'export-request-route-005',
    }));

    const result = await recordPreparedDataAccessExport({
      userId: 'user-123',
      request,
      identityReverifiedAt: new Date('2026-08-08T10:15:02.000Z'),
      persist,
      now: () => createdAt,
      createRequestReference: () => 'export-request-route-005',
    });

    expect(result).toEqual({
      status: 'unavailable',
      code: 'audit_unavailable',
    });
    expect(persist).not.toHaveBeenCalled();
  });
});
