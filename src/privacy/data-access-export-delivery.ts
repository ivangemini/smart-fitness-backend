import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import {
  authorizeDataAccessExportDownloadGrant,
  type DataAccessExportArtifactLifecycle,
  type DataAccessExportDownloadGrantPersistence,
} from './data-access-export-delivery-contract.js';
import { readDataAccessExportArtifact } from './data-access-export-storage.js';

export type DataAccessExportDeliveryResult =
  | {
      status: 'ready';
      filename: DataAccessExportArtifactLifecycle['filename'];
      mediaType: DataAccessExportArtifactLifecycle['mediaType'];
      byteLength: number;
      sha256: string;
      body: Buffer;
    }
  | {
      status: 'blocked';
      code:
        | 'delivery_not_authorized'
        | 'delivery_unavailable'
        | 'delivery_integrity_unavailable';
    };

export const deliverDataAccessExportArtifact = async (input: {
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  grant: DataAccessExportDownloadGrantPersistence;
  authenticatedUserId: string;
  token: string;
  now?: Date;
}): Promise<DataAccessExportDeliveryResult> => {
  const now = input.now ?? new Date();
  const authorization = authorizeDataAccessExportDownloadGrant({
    lifecycle: input.lifecycle,
    grant: input.grant,
    authenticatedUserId: input.authenticatedUserId,
    token: input.token,
    now,
  });
  if (authorization.status !== 'authorized') {
    return { status: 'blocked', code: 'delivery_not_authorized' };
  }

  const read = await readDataAccessExportArtifact({
    storage: input.storage,
    lifecycle: input.lifecycle,
    now,
  });
  if (read.status !== 'ready') {
    return {
      status: 'blocked',
      code:
        read.code === 'storage_integrity_mismatch'
          ? 'delivery_integrity_unavailable'
          : 'delivery_unavailable',
    };
  }

  return {
    status: 'ready',
    filename: input.lifecycle.filename,
    mediaType: input.lifecycle.mediaType,
    byteLength: read.storage.contentLength,
    sha256: read.storage.sha256,
    body: read.body,
  };
};
