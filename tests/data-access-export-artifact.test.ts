import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { createDataAccessExportAuditMetadata } from '../src/privacy/data-access-export-audit.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  generateDataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import type { DataAccessExportProjectionLoaders } from '../src/privacy/data-access-export-assembly.js';
import {
  DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
  executeAuditedDataAccessExportAssembly,
  type DataAccessExportExecutionResult,
} from '../src/privacy/data-access-export-execution.js';
import { DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION } from '../src/privacy/data-access-export-preparation.js';

type AssembledExecution = Extract<
  DataAccessExportExecutionResult,
  { status: 'assembled' }
>;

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

const createExecution = async (): Promise<AssembledExecution> => {
  const audit = createDataAccessExportAuditMetadata({
    userId: 'owner-internal-id',
    requestReference: 'export-internal-reference',
    request: {
      schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
      format: 'json_v1',
      surfaceIds: ['profile_and_account_metadata'],
    },
    idempotencyKey: 'artifact-retry-key-0001',
    identityReverifiedAt: new Date('2026-08-08T10:45:00.000Z'),
    createdAt: new Date('2026-08-08T10:45:01.000Z'),
  });
  if (!audit) throw new Error('Test audit metadata was invalid');

  const loaders: DataAccessExportProjectionLoaders = {
    profile_and_account_metadata: vi.fn(async () => profileProjection),
  };
  const execution = await executeAuditedDataAccessExportAssembly({
    audit,
    loaders,
  });
  if (execution.status !== 'assembled') {
    throw new Error(`Test execution was blocked: ${execution.code}`);
  }
  return execution;
};

describe('data-access export JSON artifact generation', () => {
  it('generates exact UTF-8 JSON bytes with fixed non-identifying metadata and SHA-256 integrity', async () => {
    const execution = await createExecution();
    const result = generateDataAccessExportJsonArtifact(execution);

    expect(result.status).toBe('generated');
    if (result.status !== 'generated') return;

    const expectedBytes = Buffer.from(
      JSON.stringify(execution.assembly),
      'utf8',
    );
    const expectedDigest = createHash('sha256')
      .update(expectedBytes)
      .digest('hex');

    expect(result.artifact).toMatchObject({
      artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
      mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
      filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
      byteLength: execution.serializedBytes,
      sha256: expectedDigest,
    });
    expect(result.artifact.bytes.equals(expectedBytes)).toBe(true);
    expect(result.artifact.byteLength).toBe(result.artifact.bytes.byteLength);
  });

  it('is deterministic for the same successful execution result', async () => {
    const execution = await createExecution();
    const first = generateDataAccessExportJsonArtifact(execution);
    const second = generateDataAccessExportJsonArtifact(execution);

    expect(first.status).toBe('generated');
    expect(second.status).toBe('generated');
    if (first.status !== 'generated' || second.status !== 'generated') return;

    expect(first.artifact.sha256).toBe(second.artifact.sha256);
    expect(first.artifact.byteLength).toBe(second.artifact.byteLength);
    expect(first.artifact.bytes.equals(second.artifact.bytes)).toBe(true);
  });

  it('keeps audit identities out of artifact metadata and bytes', async () => {
    const execution = await createExecution();
    const result = generateDataAccessExportJsonArtifact(execution);

    expect(result.status).toBe('generated');
    if (result.status !== 'generated') return;

    const serializedMetadata = JSON.stringify({
      artifactSchemaVersion: result.artifact.artifactSchemaVersion,
      mediaType: result.artifact.mediaType,
      filename: result.artifact.filename,
      byteLength: result.artifact.byteLength,
      sha256: result.artifact.sha256,
    });
    const serializedBytes = result.artifact.bytes.toString('utf8');

    for (const forbidden of [
      'owner-internal-id',
      'export-internal-reference',
      'artifact-retry-key-0001',
    ]) {
      expect(serializedMetadata).not.toContain(forbidden);
      expect(serializedBytes).not.toContain(forbidden);
    }
  });

  it('rejects invalid execution metadata before generating bytes', async () => {
    const execution = await createExecution();

    for (const invalid of [
      {
        ...execution,
        executionSchemaVersion: 2,
      },
      {
        ...execution,
        serializedBytes: 0,
      },
      {
        ...execution,
        serializedBytes: DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES + 1,
      },
    ]) {
      expect(
        generateDataAccessExportJsonArtifact(
          invalid as unknown as AssembledExecution,
        ),
      ).toEqual({ status: 'blocked', code: 'execution_invalid' });
    }

    expect(execution.executionSchemaVersion).toBe(
      DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
    );
  });

  it('fails closed if current assembly bytes no longer match the measured execution size', async () => {
    const execution = await createExecution();
    const changed = {
      ...execution,
      assembly: {
        ...execution.assembly,
        format: 'json_v1' as const,
        projections: {
          ...execution.assembly.projections,
          profile_and_account_metadata: {
            ...profileProjection,
            account: {
              ...profileProjection.account,
              displayName: 'Owner changed after execution',
            },
          },
        },
      },
    } satisfies AssembledExecution;

    expect(generateDataAccessExportJsonArtifact(changed)).toEqual({
      status: 'blocked',
      code: 'execution_size_mismatch',
    });
  });

  it('returns no artifact if the post-execution assembly can no longer be serialized', async () => {
    const execution = await createExecution();
    const cyclic = { ...execution.assembly } as Record<string, unknown>;
    cyclic.self = cyclic;
    const changed = {
      ...execution,
      assembly: cyclic,
    } as unknown as AssembledExecution;

    const result = generateDataAccessExportJsonArtifact(changed);
    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_serialization_unavailable',
    });
    expect(result).not.toHaveProperty('artifact');
  });
});
