import { createHash } from 'node:crypto';

import type {
  PrivateObjectMetadata,
  PrivateObjectStorageProvider,
  PrivateStoredObject,
} from '../modules/object-storage/index.js';
import {
  DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
} from './data-access-export-execution.js';
import type { DataAccessExportJsonArtifact } from './data-access-export-artifact.js';
import {
  dataAccessExportArtifactIsDownloadable,
  failDataAccessExportArtifact,
  markDataAccessExportArtifactAvailable,
  markDataAccessExportArtifactDeleted,
  type DataAccessExportArtifactLifecycle,
} from './data-access-export-delivery-contract.js';

export type DataAccessExportStorageDescriptor = {
  objectKey: string;
  contentType: 'application/json';
  contentLength: number;
  sha256: string;
  storedAt: string;
};

export type DataAccessExportStoreResult =
  | {
      status: 'stored';
      lifecycle: DataAccessExportArtifactLifecycle;
      storage: DataAccessExportStorageDescriptor;
    }
  | {
      status: 'blocked';
      code:
        | 'storage_contract_mismatch'
        | 'storage_unavailable'
        | 'storage_integrity_mismatch'
        | 'cleanup_failed';
      lifecycle: DataAccessExportArtifactLifecycle;
    };

export type DataAccessExportReadResult =
  | {
      status: 'ready';
      body: Buffer;
      storage: DataAccessExportStorageDescriptor;
    }
  | {
      status: 'blocked';
      code:
        | 'artifact_unavailable'
        | 'storage_unavailable'
        | 'storage_integrity_mismatch';
    };

export type DataAccessExportDeleteResult =
  | {
      status: 'deleted';
      lifecycle: DataAccessExportArtifactLifecycle;
    }
  | {
      status: 'blocked';
      code: 'cleanup_failed';
      lifecycle: DataAccessExportArtifactLifecycle;
    };

const descriptorFromStoredObject = (
  stored: PrivateStoredObject,
): DataAccessExportStorageDescriptor => ({
  objectKey: stored.metadata.objectKey,
  contentType: 'application/json',
  contentLength: stored.metadata.contentLength,
  sha256: createHash('sha256').update(stored.body).digest('hex'),
  storedAt: stored.metadata.createdAt.toISOString(),
});

const storedObjectMatchesLifecycle = (
  stored: PrivateStoredObject,
  lifecycle: DataAccessExportArtifactLifecycle,
): boolean =>
  stored.metadata.objectKey === lifecycle.objectKey &&
  stored.metadata.contentType === lifecycle.mediaType &&
  stored.metadata.contentLength === lifecycle.byteLength &&
  stored.body.byteLength === lifecycle.byteLength &&
  createHash('sha256').update(stored.body).digest('hex') === lifecycle.sha256;

const metadataMatchesLifecycle = (
  metadata: PrivateObjectMetadata,
  lifecycle: DataAccessExportArtifactLifecycle,
): boolean =>
  metadata.objectKey === lifecycle.objectKey &&
  metadata.contentType === lifecycle.mediaType &&
  metadata.contentLength === lifecycle.byteLength;

const artifactMatchesLifecycle = (
  artifact: DataAccessExportJsonArtifact,
  lifecycle: DataAccessExportArtifactLifecycle,
): boolean =>
  lifecycle.state === 'pending_storage' &&
  artifact.filename === lifecycle.filename &&
  artifact.mediaType === lifecycle.mediaType &&
  artifact.byteLength === lifecycle.byteLength &&
  artifact.bytes.byteLength === lifecycle.byteLength &&
  artifact.sha256 === lifecycle.sha256 &&
  createHash('sha256').update(artifact.bytes).digest('hex') === lifecycle.sha256;

const tryDeleteStoredObject = async (
  storage: PrivateObjectStorageProvider,
  objectKey: string,
): Promise<boolean> => {
  try {
    await storage.deletePrivateObject(objectKey);
    return true;
  } catch {
    return false;
  }
};

export const storeDataAccessExportArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  artifact: DataAccessExportJsonArtifact;
  now?: Date;
}): Promise<DataAccessExportStoreResult> => {
  const now = input.now ?? new Date();
  if (!artifactMatchesLifecycle(input.artifact, input.lifecycle)) {
    return {
      status: 'blocked',
      code: 'storage_contract_mismatch',
      lifecycle: input.lifecycle,
    };
  }

  let metadata: PrivateObjectMetadata;
  try {
    metadata = await input.storage.putPrivateObject({
      objectKey: input.lifecycle.objectKey,
      contentType: input.lifecycle.mediaType,
      body: input.artifact.bytes,
      createdAt: now,
    });
  } catch {
    return {
      status: 'blocked',
      code: 'storage_unavailable',
      lifecycle:
        failDataAccessExportArtifact(
          input.lifecycle,
          'storage_unavailable',
          now,
        ) ?? input.lifecycle,
    };
  }

  if (!metadataMatchesLifecycle(metadata, input.lifecycle)) {
    const cleaned = await tryDeleteStoredObject(
      input.storage,
      input.lifecycle.objectKey,
    );
    return {
      status: 'blocked',
      code: cleaned ? 'storage_integrity_mismatch' : 'cleanup_failed',
      lifecycle:
        failDataAccessExportArtifact(
          input.lifecycle,
          cleaned ? 'storage_integrity_mismatch' : 'cleanup_failed',
          now,
        ) ?? input.lifecycle,
    };
  }

  let stored: PrivateStoredObject | null;
  try {
    stored = await input.storage.getPrivateObject(
      input.lifecycle.objectKey,
      Math.min(
        DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
        input.lifecycle.byteLength,
      ),
    );
  } catch {
    stored = null;
  }

  if (!stored || !storedObjectMatchesLifecycle(stored, input.lifecycle)) {
    const cleaned = await tryDeleteStoredObject(
      input.storage,
      input.lifecycle.objectKey,
    );
    return {
      status: 'blocked',
      code: cleaned ? 'storage_integrity_mismatch' : 'cleanup_failed',
      lifecycle:
        failDataAccessExportArtifact(
          input.lifecycle,
          cleaned ? 'storage_integrity_mismatch' : 'cleanup_failed',
          now,
        ) ?? input.lifecycle,
    };
  }

  const available = markDataAccessExportArtifactAvailable(
    input.lifecycle,
    now,
  );
  if (!available) {
    const cleaned = await tryDeleteStoredObject(
      input.storage,
      input.lifecycle.objectKey,
    );
    return {
      status: 'blocked',
      code: cleaned ? 'storage_contract_mismatch' : 'cleanup_failed',
      lifecycle: input.lifecycle,
    };
  }

  return {
    status: 'stored',
    lifecycle: available,
    storage: descriptorFromStoredObject(stored),
  };
};

export const readDataAccessExportArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  now?: Date;
}): Promise<DataAccessExportReadResult> => {
  const now = input.now ?? new Date();
  if (!dataAccessExportArtifactIsDownloadable(input.lifecycle, now)) {
    return { status: 'blocked', code: 'artifact_unavailable' };
  }

  let stored: PrivateStoredObject | null;
  try {
    stored = await input.storage.getPrivateObject(
      input.lifecycle.objectKey,
      Math.min(
        DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
        input.lifecycle.byteLength,
      ),
    );
  } catch {
    return { status: 'blocked', code: 'storage_unavailable' };
  }
  if (!stored) return { status: 'blocked', code: 'storage_unavailable' };
  if (!storedObjectMatchesLifecycle(stored, input.lifecycle)) {
    return { status: 'blocked', code: 'storage_integrity_mismatch' };
  }

  return {
    status: 'ready',
    body: stored.body,
    storage: descriptorFromStoredObject(stored),
  };
};

export const deleteDataAccessExportArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  now?: Date;
}): Promise<DataAccessExportDeleteResult> => {
  const now = input.now ?? new Date();
  if (input.lifecycle.state === 'deleted') {
    return { status: 'deleted', lifecycle: input.lifecycle };
  }
  if (!(await tryDeleteStoredObject(input.storage, input.lifecycle.objectKey))) {
    return {
      status: 'blocked',
      code: 'cleanup_failed',
      lifecycle: input.lifecycle,
    };
  }
  return {
    status: 'deleted',
    lifecycle:
      markDataAccessExportArtifactDeleted(input.lifecycle, now) ??
      input.lifecycle,
  };
};
