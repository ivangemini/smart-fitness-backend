import { describe, expect, it, vi } from 'vitest';

import { createDataAccessExportAuditMetadata } from '../src/privacy/data-access-export-audit.js';
import type { DataAccessExportProjectionLoaders } from '../src/privacy/data-access-export-assembly.js';
import {
  DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
  executeAuditedDataAccessExportAssembly,
} from '../src/privacy/data-access-export-execution.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  type DataAccessExportPreparationRequest,
} from '../src/privacy/data-access-export-preparation.js';

const profileProjection = {
  schemaVersion: 1,
  surfaceId: 'profile_and_account_metadata',
  account: {
    email: 'owner@example.test',
    displayName: 'Owner',
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  devices: [],
  fitnessProfile: null,
} as const;

const progressProjection = {
  schemaVersion: 1,
  surfaceId: 'progress_measurements_and_weight',
  weightHistory: [],
  bodyMeasurements: [],
} as const;

const request = (
  surfaceIds: DataAccessExportPreparationRequest['surfaceIds'],
): DataAccessExportPreparationRequest => ({
  schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  format: 'json_v1',
  surfaceIds,
});

const audit = (
  surfaceIds: DataAccessExportPreparationRequest['surfaceIds'],
) => {
  const value = createDataAccessExportAuditMetadata({
    userId: 'owner-internal-id',
    requestReference: 'export-internal-reference',
    request: request(surfaceIds),
    idempotencyKey: 'execution-retry-key-0001',
    identityReverifiedAt: new Date('2026-08-08T10:30:00.000Z'),
    createdAt: new Date('2026-08-08T10:30:01.000Z'),
  });
  if (!value) throw new Error('Test audit metadata was invalid');
  return value;
};

const loaders = (): DataAccessExportProjectionLoaders => ({
  profile_and_account_metadata: vi.fn(async () => profileProjection),
  progress_measurements_and_weight: vi.fn(async () => progressProjection),
});

describe('bounded audited data-access export execution', () => {
  it('assembles from audited canonical surfaces and reports exact UTF-8 JSON size', async () => {
    const metadata = audit([
      'progress_measurements_and_weight',
      'profile_and_account_metadata',
    ]);
    const result = await executeAuditedDataAccessExportAssembly({
      audit: metadata,
      loaders: loaders(),
    });

    expect(result.status).toBe('assembled');
    if (result.status !== 'assembled') return;

    expect(result.executionSchemaVersion).toBe(
      DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
    );
    expect(result.assembly.surfaceIds).toEqual([
      'profile_and_account_metadata',
      'progress_measurements_and_weight',
    ]);
    expect(result.serializedBytes).toBe(
      Buffer.byteLength(JSON.stringify(result.assembly), 'utf8'),
    );
    expect(result.serializedBytes).toBeLessThanOrEqual(
      DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
    );

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(metadata.userId);
    expect(serialized).not.toContain(metadata.requestReference);
    expect(serialized).not.toContain(metadata.idempotencyKeyHash ?? 'missing');
    expect(serialized).not.toContain('execution-retry-key-0001');
  });

  it('rejects notice-only audited surfaces before any projection loader runs', async () => {
    const projectionLoaders = loaders();
    const result = await executeAuditedDataAccessExportAssembly({
      audit: audit([
        'profile_and_account_metadata',
        'provider_and_operational_copies',
      ]),
      loaders: projectionLoaders,
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'surface_not_candidate_export',
      surfaceId: 'provider_and_operational_copies',
    });
    for (const loader of Object.values(projectionLoaders)) {
      expect(loader).not.toHaveBeenCalled();
    }
  });

  it('rejects invalid execution-size policy before loading projections', async () => {
    const projectionLoaders = loaders();

    for (const maxSerializedBytes of [
      0,
      -1,
      1.5,
      DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES + 1,
    ]) {
      await expect(
        executeAuditedDataAccessExportAssembly({
          audit: audit(['profile_and_account_metadata']),
          loaders: projectionLoaders,
          maxSerializedBytes,
        }),
      ).resolves.toEqual({ status: 'blocked', code: 'request_invalid' });
    }

    expect(
      projectionLoaders.profile_and_account_metadata,
    ).not.toHaveBeenCalled();
  });

  it('fails all-or-nothing when a projection loader fails', async () => {
    const result = await executeAuditedDataAccessExportAssembly({
      audit: audit([
        'profile_and_account_metadata',
        'progress_measurements_and_weight',
      ]),
      loaders: {
        profile_and_account_metadata: vi.fn(async () => profileProjection),
        progress_measurements_and_weight: vi.fn(async () => {
          throw new Error('repository internals must not escape');
        }),
      },
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'projection_unavailable',
      surfaceId: 'progress_measurements_and_weight',
    });
    expect(result).not.toHaveProperty('assembly');
    expect(JSON.stringify(result)).not.toContain('repository internals');
  });

  it('returns no assembly when serialized output exceeds the configured lower bound', async () => {
    const result = await executeAuditedDataAccessExportAssembly({
      audit: audit(['profile_and_account_metadata']),
      loaders: loaders(),
      maxSerializedBytes: 64,
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'assembly_too_large',
    });
    expect(result).not.toHaveProperty('assembly');
  });

  it('fails closed if an otherwise surface-valid projection cannot be serialized', async () => {
    const cyclic: Record<string, unknown> = {
      ...profileProjection,
    };
    cyclic.self = cyclic;

    const result = await executeAuditedDataAccessExportAssembly({
      audit: audit(['profile_and_account_metadata']),
      loaders: {
        profile_and_account_metadata: vi.fn(async () => cyclic as never),
      },
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'serialization_unavailable',
    });
    expect(result).not.toHaveProperty('assembly');
  });
});
