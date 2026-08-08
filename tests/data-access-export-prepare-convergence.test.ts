import { describe, expect, it, vi } from 'vitest';

import { composePreparedDataAccessExport } from '../src/privacy/data-access-export-prepare-convergence.js';

const preparation = {
  status: 'blocked' as const,
  schemaVersion: 1 as const,
  format: 'json_v1' as const,
  identityReverified: true as const,
  reusableAuthorization: false as const,
  selectedSurfaceIds: [
    'profile_and_account_metadata' as const,
    'progress_measurements_and_weight' as const,
  ],
  tablePolicies: [],
  issueCodes: ['assembly_not_integrated' as const],
};

const audit = {
  status: 'recorded' as const,
  replayed: false,
  requestReference: 'export-authoritative-committed-reference',
};

describe('prepared data-access export convergence composition', () => {
  it('keeps the historical blocked behavior when convergence is not composed', async () => {
    await expect(
      composePreparedDataAccessExport({
        userId: 'user-123',
        audit,
        preparation,
      }),
    ).resolves.toEqual({ status: 'not_composed' });
  });

  it('passes only authenticated user and committed request reference to convergence', async () => {
    const converge = vi.fn(async () => ({
      status: 'available' as const,
      artifactReference: '11111111-1111-4111-8111-111111111111',
      expiresAt: '2026-08-09T10:00:00.000Z',
      replay: false,
    }));

    const result = await composePreparedDataAccessExport({
      userId: 'user-123',
      audit,
      preparation,
      converge,
    });

    expect(converge).toHaveBeenCalledTimes(1);
    expect(converge).toHaveBeenCalledWith({
      userId: 'user-123',
      requestReference: 'export-authoritative-committed-reference',
    });
    expect(converge.mock.calls[0]?.[0]).not.toHaveProperty('surfaceIds');
    expect(converge.mock.calls[0]?.[0]).not.toHaveProperty('password');
    expect(result).toEqual({
      status: 'available',
      dataExport: {
        schemaVersion: 1,
        format: 'json_v1',
        status: 'available',
        artifactReference: '11111111-1111-4111-8111-111111111111',
        expiresAt: '2026-08-09T10:00:00.000Z',
        replayed: false,
        reusableAuthorization: false,
        selectedSurfaceIds: [
          'profile_and_account_metadata',
          'progress_measurements_and_weight',
        ],
      },
    });
    expect(JSON.stringify(result)).not.toMatch(
      /requestReference|objectKey|sha256|tokenHash|userId/iu,
    );
  });

  it('marks a successful artifact replay when either audit or convergence replayed', async () => {
    const converge = vi.fn(async () => ({
      status: 'available' as const,
      artifactReference: '22222222-2222-4222-8222-222222222222',
      expiresAt: '2026-08-09T10:00:00.000Z',
      replay: false,
    }));

    const result = await composePreparedDataAccessExport({
      userId: 'user-123',
      audit: { ...audit, replayed: true },
      preparation,
      converge,
    });

    expect(result).toMatchObject({
      status: 'available',
      dataExport: { replayed: true },
    });
  });

  it('preserves retryability without leaking convergence failure details', async () => {
    const retryable = await composePreparedDataAccessExport({
      userId: 'user-123',
      audit,
      preparation,
      converge: vi.fn(async () => ({
        status: 'blocked' as const,
        retryable: true,
      })),
    });
    const terminal = await composePreparedDataAccessExport({
      userId: 'user-123',
      audit,
      preparation,
      converge: vi.fn(async () => ({
        status: 'blocked' as const,
        retryable: false,
      })),
    });

    expect(retryable).toEqual({ status: 'blocked', retryable: true });
    expect(terminal).toEqual({ status: 'blocked', retryable: false });
  });

  it('maps thrown convergence details to a generic unavailable state', async () => {
    const result = await composePreparedDataAccessExport({
      userId: 'user-123',
      audit,
      preparation,
      converge: vi.fn(async () => {
        throw new Error('private-object-key:secret-provider-detail');
      }),
    });

    expect(result).toEqual({ status: 'unavailable' });
    expect(JSON.stringify(result)).not.toContain('secret-provider-detail');
  });
});
