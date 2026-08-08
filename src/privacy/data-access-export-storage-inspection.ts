import { createHash } from 'node:crypto';

import type {
  PrivateObjectStorageProvider,
  PrivateStoredObject,
} from '../modules/object-storage/index.js';
import type { DataAccessExportArtifactLifecycle } from './data-access-export-delivery-contract.js';
import { DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES } from './data-access-export-execution.js';

export type DataAccessExportStorageInspectionResult =
  | { status: 'missing' }
  | { status: 'matching'; body: Buffer }
  | { status: 'mismatch' }
  | { status: 'unavailable' };

const storedObjectMatchesLifecycle = (
  stored: PrivateStoredObject,
  lifecycle: DataAccessExportArtifactLifecycle,
): boolean =>
  stored.metadata.objectKey === lifecycle.objectKey &&
  stored.metadata.contentType === lifecycle.mediaType &&
  stored.metadata.contentLength === lifecycle.byteLength &&
  stored.body.byteLength === lifecycle.byteLength &&
  createHash('sha256').update(stored.body).digest('hex') === lifecycle.sha256;

export const inspectDataAccessExportStoredArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
}): Promise<DataAccessExportStorageInspectionResult> => {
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
    return { status: 'unavailable' };
  }

  if (!stored) return { status: 'missing' };
  if (!storedObjectMatchesLifecycle(stored, input.lifecycle)) {
    return { status: 'mismatch' };
  }
  return { status: 'matching', body: stored.body };
};
