import { createHash, randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { DataAccessExportProjectionLoaders } from '../src/privacy/data-access-export-assembly.js';
import { createDataAccessExportRequestIdentity } from '../src/privacy/data-access-export-audit.js';
import { buildCommittedDataAccessExportArtifact } from '../src/privacy/data-access-export-committed-artifact.js';
import { committedDataAccessExportRequestToAudit } from '../src/privacy/data-access-export-committed-request.js';
import type { DataAccessExportProfileProjection } from '../src/privacy/data-access-export-profile-projection.js';
import type { DataAccessExportRequestRow } from '../src/schema/data-access-export-requests.js';

const USER_ID = randomUUID();
const OTHER_USER_ID = randomUUID();
const REQUEST_REFERENCE = `export-${randomUUID()}`;
const CREATED_AT = new Date('2026-08-08T16:00:00.000Z');
const REVERIFIED_AT = new Date('2026-08-08T15:59:55.000Z');

const profileProjection = (
  displayName: string | null = 'Committed User',
): DataAccessExportProfileProjection => ({
  schemaVersion: 1,
  surfaceId: 'profile_and_account_metadata',
  account: {
    email: 'committed@example.test',
    displayName,
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  },
  devices: [],
  fitnessProfile: null,
});

const requestFingerprint = (): string => {
  const identity = createDataAccessExportRequestIdentity({
    userId: USER_ID,
    request: {
      schemaVersion: 1,
      format: 'json_v1',
      surfaceIds: ['profile_and_account_metadata'],
    },
  });
  if (!identity) throw new Error('Fixture identity failed');
  return identity.requestFingerprint;
};

const createRow = (
  overrides: Partial<DataAccessExportRequestRow> = {},
): DataAccessExportRequestRow => ({
  id: randomUUID(),
  userId: USER_ID,
  requestReference: REQUEST_REFERENCE,
  auditSchemaVersion: 1,
  preparationSchemaVersion: 1,
  format: 'json_v1',
  surfaceIds: ['profile_and_account_metadata'],
  requestFingerprint: requestFingerprint(),
  idempotencyKeyHash: createHash('sha256')
    .update('committed-idempotency', 'utf8')
    .digest('hex'),
  identityReverifiedAt: REVERIFIED_AT,
  createdAt: CREATED_AT,
  ...overrides,
});

const createReader = (
  row: DataAccessExportRequestRow | null = createRow(),
) => ({
  getOwnedByRequestReference: vi.fn().mockResolvedValue(row),
});

const createLoaders = (
  projection: DataAccessExportProfileProjection = profileProjection(),
): DataAccessExportProjectionLoaders => ({
  profile_and_account_metadata: vi.fn().mockResolvedValue(projection),
  nutrition_and_meal_data: vi.fn(async () => {
    throw new Error('Unselected loader must not execute');
  }),
});

describe('committed data-access export artifact builder', () => {
  it('builds exact JSON bytes only from the committed canonical surfaces', async () => {
    const reader = createReader();
    const loaders = createLoaders();

    const result = await buildCommittedDataAccessExportArtifact({
      authenticatedUserId: USER_ID,
      requestReference: REQUEST_REFERENCE,
      requests: reader,
      loaders,
    });

    expect(result.status).toBe('generated');
    if (result.status !== 'generated')
      throw new Error('Artifact was not generated');

    expect(reader.getOwnedByRequestReference).toHaveBeenCalledWith(
      USER_ID,
      REQUEST_REFERENCE,
    );
    expect(loaders.profile_and_account_metadata).toHaveBeenCalledTimes(1);
    expect(loaders.nutrition_and_meal_data).not.toHaveBeenCalled();
    expect(result.audit.canonicalSurfaceIds).toEqual([
      'profile_and_account_metadata',
    ]);
    expect(result.audit.reusableAuthorizationStored).toBe(false);

    const parsed = JSON.parse(result.artifact.bytes.toString('utf8')) as {
      surfaceIds: string[];
      projections: unknown[];
    };
    expect(parsed.surfaceIds).toEqual(['profile_and_account_metadata']);
    expect(parsed.projections).toEqual([profileProjection()]);
    expect(result.artifact.byteLength).toBe(result.artifact.bytes.byteLength);
    expect(result.artifact.sha256).toBe(
      createHash('sha256').update(result.artifact.bytes).digest('hex'),
    );
  });

  it('blocks an owner mismatch before executing any projection loader', async () => {
    const reader = createReader(createRow());
    const loaders = createLoaders();

    await expect(
      buildCommittedDataAccessExportArtifact({
        authenticatedUserId: OTHER_USER_ID,
        requestReference: REQUEST_REFERENCE,
        requests: reader,
        loaders,
      }),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'committed_request_invalid',
    });
    expect(loaders.profile_and_account_metadata).not.toHaveBeenCalled();
  });

  it('blocks unavailable or missing committed request state before loaders', async () => {
    const unavailableReader = {
      getOwnedByRequestReference: vi
        .fn()
        .mockRejectedValue(new Error('db secret')),
    };
    const loaders = createLoaders();

    await expect(
      buildCommittedDataAccessExportArtifact({
        authenticatedUserId: USER_ID,
        requestReference: REQUEST_REFERENCE,
        requests: unavailableReader,
        loaders,
      }),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'committed_request_unavailable',
    });
    await expect(
      buildCommittedDataAccessExportArtifact({
        authenticatedUserId: USER_ID,
        requestReference: REQUEST_REFERENCE,
        requests: createReader(null),
        loaders,
      }),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'committed_request_not_found',
    });
    expect(loaders.profile_and_account_metadata).not.toHaveBeenCalled();
  });

  it.each([
    [
      'duplicate surface IDs',
      {
        surfaceIds: [
          'profile_and_account_metadata',
          'profile_and_account_metadata',
        ],
      },
    ],
    [
      'non-canonical surface order',
      {
        surfaceIds: ['nutrition_and_meal_data', 'profile_and_account_metadata'],
      },
    ],
    ['fingerprint mismatch', { requestFingerprint: 'a'.repeat(64) }],
    ['invalid idempotency hash', { idempotencyKeyHash: 'raw-idempotency-key' }],
    [
      'future reverification',
      {
        identityReverifiedAt: new Date(CREATED_AT.getTime() + 1),
      },
    ],
    ['unsupported audit schema', { auditSchemaVersion: 2 }],
  ])('rejects corrupted committed state: %s', async (_label, overrides) => {
    const row = createRow(overrides as Partial<DataAccessExportRequestRow>);
    const loaders = createLoaders();

    expect(
      committedDataAccessExportRequestToAudit({
        authenticatedUserId: USER_ID,
        requestReference: REQUEST_REFERENCE,
        row,
      }),
    ).toBeNull();
    await expect(
      buildCommittedDataAccessExportArtifact({
        authenticatedUserId: USER_ID,
        requestReference: REQUEST_REFERENCE,
        requests: createReader(row),
        loaders,
      }),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'committed_request_invalid',
    });
    expect(loaders.profile_and_account_metadata).not.toHaveBeenCalled();
  });

  it('inherits the audited execution size ceiling and returns no artifact', async () => {
    const loaders = createLoaders(profileProjection('x'.repeat(512)));

    const result = await buildCommittedDataAccessExportArtifact({
      authenticatedUserId: USER_ID,
      requestReference: REQUEST_REFERENCE,
      requests: createReader(),
      loaders,
      maxSerializedBytes: 128,
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'execution_blocked',
      executionCode: 'assembly_too_large',
    });
  });

  it('fails closed when a committed surface has no projection loader', async () => {
    const result = await buildCommittedDataAccessExportArtifact({
      authenticatedUserId: USER_ID,
      requestReference: REQUEST_REFERENCE,
      requests: createReader(),
      loaders: {},
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'execution_blocked',
      executionCode: 'projection_loader_unavailable',
      surfaceId: 'profile_and_account_metadata',
    });
  });
});
