import { createHash } from 'node:crypto';

import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import type { DataAccessExportDeliveryRepository } from '../repositories/data-access-export-delivery-repository.js';
import type { DataAccessExportArtifactRow } from '../schema/data-access-export-delivery.js';
import type { DataAccessExportJsonArtifact } from './data-access-export-artifact.js';
import type { DataAccessExportProjectionLoaders } from './data-access-export-assembly.js';
import {
  buildCommittedDataAccessExportArtifact,
  type DataAccessExportCommittedArtifactBuildResult,
  type DataAccessExportCommittedRequestReader,
} from './data-access-export-committed-artifact.js';
import {
  buildDataAccessExportPrivateObjectKey,
  createDataAccessExportArtifactLifecycle,
  type DataAccessExportArtifactFailureCode,
  type DataAccessExportArtifactLifecycle,
} from './data-access-export-delivery-contract.js';
import { inspectDataAccessExportStoredArtifact } from './data-access-export-storage-inspection.js';

const SHA256_PATTERN = /^[0-9a-f]{64}$/u;

export type DataAccessExportConvergenceStore = Pick<
  DataAccessExportDeliveryRepository,
  | 'getOwnedArtifactByRequestReference'
  | 'getOwnedArtifact'
  | 'createOrReplayArtifact'
  | 'markArtifactAvailable'
  | 'failPendingArtifact'
>;

export type DataAccessExportCommittedArtifactBuilder = (input: {
  authenticatedUserId: string;
  requestReference: string;
}) => Promise<DataAccessExportCommittedArtifactBuildResult>;

type DataAccessExportStorageConvergenceBuildDependencies =
  | {
      artifactBuilder: DataAccessExportCommittedArtifactBuilder;
      requests?: never;
      loaders?: never;
    }
  | {
      artifactBuilder?: undefined;
      requests: DataAccessExportCommittedRequestReader;
      loaders: DataAccessExportProjectionLoaders;
    };

export type DataAccessExportStorageConvergenceResult =
  | {
      status: 'available';
      artifactReference: string;
      expiresAt: string;
      replay: boolean;
    }
  | {
      status: 'blocked';
      code:
        | 'request_invalid'
        | 'artifact_build_blocked'
        | 'artifact_contract_mismatch'
        | 'artifact_generation_drift'
        | 'artifact_terminal'
        | 'artifact_expired'
        | 'storage_unavailable'
        | 'storage_outcome_unknown'
        | 'storage_integrity_mismatch'
        | 'persistence_unavailable';
      retryable: boolean;
    };

const validDate = (value: Date): boolean => Number.isFinite(value.getTime());

const rowToLifecycle = (
  row: DataAccessExportArtifactRow,
  requestReference: string,
): DataAccessExportArtifactLifecycle | null => {
  let expectedObjectKey: string;
  try {
    expectedObjectKey = buildDataAccessExportPrivateObjectKey(
      row.artifactReference,
    );
  } catch {
    return null;
  }

  if (
    row.deliverySchemaVersion !== 1 ||
    row.filename !== 'smart-fitness-data-export.json' ||
    row.mediaType !== 'application/json' ||
    row.objectKey !== expectedObjectKey ||
    !Number.isSafeInteger(row.byteLength) ||
    row.byteLength < 1 ||
    !SHA256_PATTERN.test(row.sha256) ||
    !validDate(row.createdAt) ||
    !validDate(row.expiresAt) ||
    row.expiresAt.getTime() <= row.createdAt.getTime()
  ) {
    return null;
  }

  return {
    deliverySchemaVersion: 1,
    artifactReference: row.artifactReference,
    userId: row.userId,
    requestReference,
    objectKey: row.objectKey,
    filename: 'smart-fitness-data-export.json',
    mediaType: 'application/json',
    byteLength: row.byteLength,
    sha256: row.sha256,
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    availableAt: row.availableAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    failedAt: row.failedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    failureCode: row.failureCode,
  };
};

const artifactMatchesLifecycle = (
  artifact: DataAccessExportJsonArtifact,
  lifecycle: DataAccessExportArtifactLifecycle,
): boolean =>
  artifact.filename === lifecycle.filename &&
  artifact.mediaType === lifecycle.mediaType &&
  artifact.byteLength === lifecycle.byteLength &&
  artifact.bytes.byteLength === lifecycle.byteLength &&
  artifact.sha256 === lifecycle.sha256 &&
  createHash('sha256').update(artifact.bytes).digest('hex') ===
    lifecycle.sha256;

const lifecycleContractMatches = (
  expected: DataAccessExportArtifactLifecycle,
  actual: DataAccessExportArtifactLifecycle,
): boolean =>
  actual.deliverySchemaVersion === expected.deliverySchemaVersion &&
  actual.artifactReference === expected.artifactReference &&
  actual.userId === expected.userId &&
  actual.requestReference === expected.requestReference &&
  actual.objectKey === expected.objectKey &&
  actual.filename === expected.filename &&
  actual.mediaType === expected.mediaType &&
  actual.byteLength === expected.byteLength &&
  actual.sha256 === expected.sha256 &&
  actual.createdAt === expected.createdAt &&
  actual.expiresAt === expected.expiresAt;

const availableResult = (
  lifecycle: DataAccessExportArtifactLifecycle,
  replay: boolean,
): DataAccessExportStorageConvergenceResult => ({
  status: 'available',
  artifactReference: lifecycle.artifactReference,
  expiresAt: lifecycle.expiresAt,
  replay,
});

const terminalResult = (): DataAccessExportStorageConvergenceResult => ({
  status: 'blocked',
  code: 'artifact_terminal',
  retryable: false,
});

const inspectAvailableArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  now: Date;
}): Promise<DataAccessExportStorageConvergenceResult> => {
  if (input.now.getTime() >= Date.parse(input.lifecycle.expiresAt)) {
    return { status: 'blocked', code: 'artifact_expired', retryable: false };
  }
  const inspection = await inspectDataAccessExportStoredArtifact({
    storage: input.storage,
    lifecycle: input.lifecycle,
  });
  if (inspection.status === 'matching') {
    return availableResult(input.lifecycle, true);
  }
  if (inspection.status === 'mismatch') {
    return {
      status: 'blocked',
      code: 'storage_integrity_mismatch',
      retryable: false,
    };
  }
  return {
    status: 'blocked',
    code: 'storage_unavailable',
    retryable: true,
  };
};

const recoverPersistedArtifact = async (input: {
  store: DataAccessExportConvergenceStore;
  userId: string;
  requestReference: string;
}): Promise<DataAccessExportArtifactRow | null | 'unavailable'> => {
  try {
    return await input.store.getOwnedArtifactByRequestReference(
      input.userId,
      input.requestReference,
    );
  } catch {
    return 'unavailable';
  }
};

type DurablePendingFailure =
  | {
      resultCode: 'artifact_generation_drift';
      failureCode: Extract<
        DataAccessExportArtifactFailureCode,
        'generation_drift'
      >;
    }
  | {
      resultCode: 'storage_integrity_mismatch';
      failureCode: Extract<
        DataAccessExportArtifactFailureCode,
        'storage_integrity_mismatch'
      >;
    };

const persistPendingTerminalFailure = async (input: {
  store: DataAccessExportConvergenceStore;
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  row: DataAccessExportArtifactRow;
  now: Date;
  failure: DurablePendingFailure;
}): Promise<DataAccessExportStorageConvergenceResult> => {
  const terminalFailure = (): DataAccessExportStorageConvergenceResult => ({
    status: 'blocked',
    code: input.failure.resultCode,
    retryable: false,
  });

  let updated: DataAccessExportArtifactRow | null = null;
  try {
    updated = await input.store.failPendingArtifact(
      input.lifecycle.userId,
      input.lifecycle.artifactReference,
      input.row.stateVersion,
      input.failure.failureCode,
      input.now,
    );
  } catch {
    // A committed failure transition may have lost its response. Re-read below.
  }

  let candidate = updated;
  if (!candidate) {
    try {
      candidate = await input.store.getOwnedArtifact(
        input.lifecycle.userId,
        input.lifecycle.artifactReference,
      );
    } catch {
      return {
        status: 'blocked',
        code: 'persistence_unavailable',
        retryable: true,
      };
    }
  }
  if (!candidate) {
    return {
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    };
  }

  const lifecycle = rowToLifecycle(candidate, input.lifecycle.requestReference);
  if (!lifecycle || !lifecycleContractMatches(input.lifecycle, lifecycle)) {
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }
  if (lifecycle.state === 'failed') {
    return lifecycle.failureCode === input.failure.failureCode
      ? terminalFailure()
      : terminalResult();
  }
  if (lifecycle.state === 'available') {
    return inspectAvailableArtifact({
      storage: input.storage,
      lifecycle,
      now: input.now,
    });
  }
  if (lifecycle.state === 'revoked' || lifecycle.state === 'deleted') {
    return terminalResult();
  }
  return {
    status: 'blocked',
    code: 'persistence_unavailable',
    retryable: true,
  };
};

const finalizeAvailable = async (input: {
  store: DataAccessExportConvergenceStore;
  userId: string;
  requestReference: string;
  row: DataAccessExportArtifactRow;
  validateLifecycle: (lifecycle: DataAccessExportArtifactLifecycle) => boolean;
  now: Date;
  replay: boolean;
}): Promise<DataAccessExportStorageConvergenceResult> => {
  try {
    const updated = await input.store.markArtifactAvailable(
      input.userId,
      input.row.artifactReference,
      input.row.stateVersion,
      input.now,
    );
    if (updated) {
      const lifecycle = rowToLifecycle(updated, input.requestReference);
      if (
        lifecycle?.state === 'available' &&
        input.validateLifecycle(lifecycle)
      ) {
        return availableResult(lifecycle, input.replay);
      }
      return {
        status: 'blocked',
        code: 'persistence_unavailable',
        retryable: true,
      };
    }
  } catch {
    // A committed transition may have lost its response. Re-read below.
  }

  let recovered: DataAccessExportArtifactRow | null;
  try {
    recovered = await input.store.getOwnedArtifact(
      input.userId,
      input.row.artifactReference,
    );
  } catch {
    return {
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    };
  }
  if (!recovered) {
    return {
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    };
  }

  const lifecycle = rowToLifecycle(recovered, input.requestReference);
  if (!lifecycle || !input.validateLifecycle(lifecycle)) {
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }
  if (lifecycle.state === 'available') {
    return availableResult(lifecycle, true);
  }
  if (
    lifecycle.state === 'revoked' ||
    lifecycle.state === 'failed' ||
    lifecycle.state === 'deleted'
  ) {
    return terminalResult();
  }
  return {
    status: 'blocked',
    code: 'persistence_unavailable',
    retryable: true,
  };
};

const convergePendingArtifact = async (input: {
  store: DataAccessExportConvergenceStore;
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  row: DataAccessExportArtifactRow;
  artifact: DataAccessExportJsonArtifact;
  now: Date;
  replay: boolean;
}): Promise<DataAccessExportStorageConvergenceResult> => {
  if (input.now.getTime() >= Date.parse(input.lifecycle.expiresAt)) {
    return { status: 'blocked', code: 'artifact_expired', retryable: false };
  }
  if (!artifactMatchesLifecycle(input.artifact, input.lifecycle)) {
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }

  const before = await inspectDataAccessExportStoredArtifact({
    storage: input.storage,
    lifecycle: input.lifecycle,
  });
  if (before.status === 'unavailable') {
    return { status: 'blocked', code: 'storage_unavailable', retryable: true };
  }
  if (before.status === 'mismatch') {
    return persistPendingTerminalFailure({
      store: input.store,
      storage: input.storage,
      lifecycle: input.lifecycle,
      row: input.row,
      now: input.now,
      failure: {
        resultCode: 'storage_integrity_mismatch',
        failureCode: 'storage_integrity_mismatch',
      },
    });
  }

  if (before.status === 'missing') {
    try {
      await input.storage.putPrivateObject({
        objectKey: input.lifecycle.objectKey,
        contentType: input.lifecycle.mediaType,
        body: input.artifact.bytes,
        createdAt: input.now,
      });
    } catch {
      // The provider may have committed the write before its response was lost.
    }

    const after = await inspectDataAccessExportStoredArtifact({
      storage: input.storage,
      lifecycle: input.lifecycle,
    });
    if (after.status === 'mismatch') {
      return persistPendingTerminalFailure({
        store: input.store,
        storage: input.storage,
        lifecycle: input.lifecycle,
        row: input.row,
        now: input.now,
        failure: {
          resultCode: 'storage_integrity_mismatch',
          failureCode: 'storage_integrity_mismatch',
        },
      });
    }
    if (after.status !== 'matching') {
      return {
        status: 'blocked',
        code: 'storage_outcome_unknown',
        retryable: true,
      };
    }
  }

  return finalizeAvailable({
    store: input.store,
    userId: input.lifecycle.userId,
    requestReference: input.lifecycle.requestReference,
    row: input.row,
    validateLifecycle: (lifecycle) =>
      artifactMatchesLifecycle(input.artifact, lifecycle),
    now: input.now,
    replay: input.replay || before.status === 'matching',
  });
};

export const convergeCommittedDataAccessExportStorage = async (
  input: {
    authenticatedUserId: string;
    requestReference: string;
    store: DataAccessExportConvergenceStore;
    storage: PrivateObjectStorageProvider;
    now?: () => Date;
    retentionMs?: number | undefined;
  } & DataAccessExportStorageConvergenceBuildDependencies,
): Promise<DataAccessExportStorageConvergenceResult> => {
  const userId = input.authenticatedUserId.trim();
  const requestReference = input.requestReference.trim();
  if (!userId || !requestReference) {
    return { status: 'blocked', code: 'request_invalid', retryable: false };
  }
  const now = input.now?.() ?? new Date();

  const existing = await recoverPersistedArtifact({
    store: input.store,
    userId,
    requestReference,
  });
  if (existing === 'unavailable') {
    return {
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    };
  }
  if (existing) {
    const lifecycle = rowToLifecycle(existing, requestReference);
    if (!lifecycle || lifecycle.userId !== userId) {
      return {
        status: 'blocked',
        code: 'artifact_contract_mismatch',
        retryable: false,
      };
    }
    if (lifecycle.state === 'available') {
      return inspectAvailableArtifact({
        storage: input.storage,
        lifecycle,
        now,
      });
    }
    if (
      lifecycle.state === 'revoked' ||
      lifecycle.state === 'failed' ||
      lifecycle.state === 'deleted'
    ) {
      return terminalResult();
    }
    if (lifecycle.state === 'pending_storage') {
      if (now.getTime() >= Date.parse(lifecycle.expiresAt)) {
        return {
          status: 'blocked',
          code: 'artifact_expired',
          retryable: false,
        };
      }
      const inspection = await inspectDataAccessExportStoredArtifact({
        storage: input.storage,
        lifecycle,
      });
      if (inspection.status === 'unavailable') {
        return {
          status: 'blocked',
          code: 'storage_unavailable',
          retryable: true,
        };
      }
      if (inspection.status === 'mismatch') {
        return persistPendingTerminalFailure({
          store: input.store,
          storage: input.storage,
          lifecycle,
          row: existing,
          now,
          failure: {
            resultCode: 'storage_integrity_mismatch',
            failureCode: 'storage_integrity_mismatch',
          },
        });
      }
      if (inspection.status === 'matching') {
        return finalizeAvailable({
          store: input.store,
          userId,
          requestReference,
          row: existing,
          validateLifecycle: (candidate) =>
            lifecycleContractMatches(lifecycle, candidate),
          now,
          replay: true,
        });
      }
    }
  }

  let built: DataAccessExportCommittedArtifactBuildResult;
  try {
    built = input.artifactBuilder
      ? await input.artifactBuilder({
          authenticatedUserId: userId,
          requestReference,
        })
      : await buildCommittedDataAccessExportArtifact({
          authenticatedUserId: userId,
          requestReference,
          requests: input.requests,
          loaders: input.loaders,
        });
  } catch {
    return {
      status: 'blocked',
      code: 'artifact_build_blocked',
      retryable: true,
    };
  }
  if (built.status !== 'generated') {
    return {
      status: 'blocked',
      code: 'artifact_build_blocked',
      retryable:
        built.code === 'committed_request_unavailable' ||
        (built.code === 'execution_blocked' &&
          built.executionCode === 'projection_unavailable'),
    };
  }

  let row = existing;
  let replay = Boolean(existing);
  if (!row) {
    const lifecycle = createDataAccessExportArtifactLifecycle({
      userId,
      requestReference,
      artifact: built.artifact,
      now,
      ...(input.retentionMs !== undefined
        ? { retentionMs: input.retentionMs }
        : {}),
    });
    if (!lifecycle) {
      return {
        status: 'blocked',
        code: 'artifact_contract_mismatch',
        retryable: false,
      };
    }

    try {
      const persisted = await input.store.createOrReplayArtifact(lifecycle);
      row = persisted.row;
      replay = persisted.status === 'replay';
    } catch {
      const recovered = await recoverPersistedArtifact({
        store: input.store,
        userId,
        requestReference,
      });
      if (!recovered || recovered === 'unavailable') {
        return {
          status: 'blocked',
          code: 'persistence_unavailable',
          retryable: true,
        };
      }
      row = recovered;
      replay = true;
    }
  }

  const lifecycle = rowToLifecycle(row, requestReference);
  if (!lifecycle || lifecycle.userId !== userId) {
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }
  if (lifecycle.state === 'available') {
    return inspectAvailableArtifact({ storage: input.storage, lifecycle, now });
  }
  if (
    lifecycle.state === 'revoked' ||
    lifecycle.state === 'failed' ||
    lifecycle.state === 'deleted'
  ) {
    return terminalResult();
  }
  if (!artifactMatchesLifecycle(built.artifact, lifecycle)) {
    if (replay) {
      return persistPendingTerminalFailure({
        store: input.store,
        storage: input.storage,
        lifecycle,
        row,
        now,
        failure: {
          resultCode: 'artifact_generation_drift',
          failureCode: 'generation_drift',
        },
      });
    }
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }

  return convergePendingArtifact({
    store: input.store,
    storage: input.storage,
    lifecycle,
    row,
    artifact: built.artifact,
    now,
    replay,
  });
};
