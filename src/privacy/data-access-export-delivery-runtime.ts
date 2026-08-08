import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import type { DataAccessExportDeliveryRepository } from '../repositories/data-access-export-delivery-repository.js';
import type {
  DataAccessExportRuntimeRepository,
  OwnedDataAccessExportArtifactRecord,
} from '../repositories/data-access-export-runtime-repository.js';
import type { DataAccessExportDownloadGrantRow } from '../schema/data-access-export-delivery.js';
import {
  DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION,
  dataAccessExportArtifactIsDownloadable,
  hashDataAccessExportDownloadGrantToken,
  issueDataAccessExportDownloadGrant,
  type DataAccessExportArtifactLifecycle,
  type DataAccessExportDownloadGrantPersistence,
} from './data-access-export-delivery-contract.js';
import { deliverDataAccessExportArtifact } from './data-access-export-delivery.js';

export const DATA_ACCESS_EXPORT_RUNTIME_SCHEMA_VERSION = 1 as const;

export type DataAccessExportRuntimeStatus = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_RUNTIME_SCHEMA_VERSION;
  artifactReference: string;
  state: DataAccessExportArtifactLifecycle['state'];
  createdAt: string;
  expiresAt: string;
  availableAt: string | null;
  revokedAt: string | null;
  failedAt: string | null;
  deletedAt: string | null;
  downloadAvailable: boolean;
};

export type DataAccessExportStatusResult =
  | { status: 'ready'; value: DataAccessExportRuntimeStatus }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type DataAccessExportGrantIssueResult =
  | {
      status: 'issued';
      artifactReference: string;
      token: string;
      expiresAt: string;
    }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type DataAccessExportRuntimeDownloadResult =
  | {
      status: 'ready';
      artifactReference: string;
      filename: string;
      mediaType: 'application/json';
      byteLength: number;
      body: Buffer;
    }
  | { status: 'not_found' }
  | { status: 'not_authorized' }
  | { status: 'unavailable' };

export type DataAccessExportRuntimeArtifactStore = Pick<
  DataAccessExportRuntimeRepository,
  'getOwnedArtifactRecord'
>;

export type DataAccessExportRuntimeDeliveryStore = Pick<
  DataAccessExportDeliveryRepository,
  'persistDownloadGrant' | 'getOwnedDownloadGrantByTokenHash'
>;

const isoOrNull = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

const lifecycleFromRecord = (
  record: OwnedDataAccessExportArtifactRecord,
): DataAccessExportArtifactLifecycle | null => {
  const artifact = record.artifact;
  if (
    artifact.deliverySchemaVersion !==
      DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION ||
    !record.requestReference.trim()
  ) {
    return null;
  }

  return {
    deliverySchemaVersion: DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION,
    artifactReference: artifact.artifactReference,
    userId: artifact.userId,
    requestReference: record.requestReference,
    objectKey: artifact.objectKey,
    filename: 'smart-fitness-data-export.json',
    mediaType: 'application/json',
    byteLength: artifact.byteLength,
    sha256: artifact.sha256,
    state: artifact.state,
    createdAt: artifact.createdAt.toISOString(),
    expiresAt: artifact.expiresAt.toISOString(),
    availableAt: isoOrNull(artifact.availableAt),
    revokedAt: isoOrNull(artifact.revokedAt),
    failedAt: isoOrNull(artifact.failedAt),
    deletedAt: isoOrNull(artifact.deletedAt),
    failureCode: artifact.failureCode,
  };
};

const grantFromRow = (
  artifactReference: string,
  row: DataAccessExportDownloadGrantRow,
): DataAccessExportDownloadGrantPersistence | null => {
  if (
    row.deliverySchemaVersion !== DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION
  ) {
    return null;
  }
  return {
    deliverySchemaVersion: DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION,
    artifactReference,
    userId: row.userId,
    tokenHash: row.tokenHash,
    issuedAt: row.issuedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: isoOrNull(row.revokedAt),
  };
};

export class DataAccessExportDeliveryRuntimeService {
  constructor(
    private readonly artifacts: DataAccessExportRuntimeArtifactStore,
    private readonly deliveryState: DataAccessExportRuntimeDeliveryStore,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getStatus(
    authenticatedUserId: string,
    artifactReference: string,
  ): Promise<DataAccessExportStatusResult> {
    const record = await this.artifacts.getOwnedArtifactRecord(
      authenticatedUserId,
      artifactReference,
    );
    if (!record) return { status: 'not_found' };
    const lifecycle = lifecycleFromRecord(record);
    if (!lifecycle) return { status: 'unavailable' };
    const now = this.now();
    return {
      status: 'ready',
      value: {
        schemaVersion: DATA_ACCESS_EXPORT_RUNTIME_SCHEMA_VERSION,
        artifactReference: lifecycle.artifactReference,
        state: lifecycle.state,
        createdAt: lifecycle.createdAt,
        expiresAt: lifecycle.expiresAt,
        availableAt: lifecycle.availableAt,
        revokedAt: lifecycle.revokedAt,
        failedAt: lifecycle.failedAt,
        deletedAt: lifecycle.deletedAt,
        downloadAvailable: dataAccessExportArtifactIsDownloadable(
          lifecycle,
          now,
        ),
      },
    };
  }

  async issueGrant(
    authenticatedUserId: string,
    artifactReference: string,
  ): Promise<DataAccessExportGrantIssueResult> {
    const record = await this.artifacts.getOwnedArtifactRecord(
      authenticatedUserId,
      artifactReference,
    );
    if (!record) return { status: 'not_found' };
    const lifecycle = lifecycleFromRecord(record);
    if (!lifecycle) return { status: 'unavailable' };

    const issued = issueDataAccessExportDownloadGrant({
      lifecycle,
      authenticatedUserId,
      now: this.now(),
    });
    if (!issued) return { status: 'unavailable' };
    const persisted = await this.deliveryState.persistDownloadGrant(
      issued.persistence,
    );
    if (!persisted) return { status: 'unavailable' };

    return {
      status: 'issued',
      artifactReference: lifecycle.artifactReference,
      token: issued.token,
      expiresAt: issued.persistence.expiresAt,
    };
  }

  async download(
    authenticatedUserId: string,
    artifactReference: string,
    token: string,
  ): Promise<DataAccessExportRuntimeDownloadResult> {
    const record = await this.artifacts.getOwnedArtifactRecord(
      authenticatedUserId,
      artifactReference,
    );
    if (!record) return { status: 'not_found' };
    const lifecycle = lifecycleFromRecord(record);
    if (!lifecycle) return { status: 'unavailable' };

    const tokenHash = hashDataAccessExportDownloadGrantToken(
      lifecycle.artifactReference,
      token,
    );
    const grantRow = await this.deliveryState.getOwnedDownloadGrantByTokenHash(
      authenticatedUserId,
      lifecycle.artifactReference,
      tokenHash,
    );
    if (!grantRow) return { status: 'not_authorized' };
    const grant = grantFromRow(lifecycle.artifactReference, grantRow);
    if (!grant) return { status: 'not_authorized' };

    const delivered = await deliverDataAccessExportArtifact({
      storage: this.storage,
      lifecycle,
      grant,
      authenticatedUserId,
      token,
      now: this.now(),
    });
    if (delivered.status === 'ready') {
      return {
        status: 'ready',
        artifactReference: lifecycle.artifactReference,
        filename: delivered.filename,
        mediaType: delivered.mediaType,
        byteLength: delivered.body.byteLength,
        body: delivered.body,
      };
    }
    if (delivered.code === 'delivery_not_authorized') {
      return { status: 'not_authorized' };
    }
    return { status: 'unavailable' };
  }
}
