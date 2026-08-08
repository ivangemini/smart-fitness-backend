import { randomUUID } from 'node:crypto';

import {
  assertPrivateDataAccessExportObjectKey,
  type PrivateObjectStorageProvider,
} from '../../modules/object-storage/index.js';
import type {
  ClaimedDataAccessExportCleanup,
  DataAccessExportCleanupOperationRepository,
} from '../../repositories/data-access-export-cleanup-operation-repository.js';

const MAX_DATA_ACCESS_EXPORT_CLEANUP_BATCH = 100;
const DEFAULT_DATA_ACCESS_EXPORT_CLEANUP_LEASE_MS = 60_000;

export const DATA_ACCESS_EXPORT_CLEANUP_ERROR_CODES = [
  'DATA_ACCESS_EXPORT_PRIVATE_STORAGE_UNAVAILABLE',
] as const;
export type DataAccessExportCleanupErrorCode =
  (typeof DATA_ACCESS_EXPORT_CLEANUP_ERROR_CODES)[number];

export type DataAccessExportCleanupOperationStore = Pick<
  DataAccessExportCleanupOperationRepository,
  'claimNextDue' | 'releaseClaim' | 'completeClaimAfterStorageDeletion'
>;

export type DataAccessExportCleanupBatchResult = {
  claimed: number;
  completed: number;
  failed: number;
};

export type DataAccessExportCleanupOptions = {
  now?: () => Date;
  leaseMs?: number;
};

export class DataAccessExportCleanupService {
  private readonly now: () => Date;
  private readonly leaseMs: number;

  constructor(
    private readonly operations: DataAccessExportCleanupOperationStore,
    private readonly storage: PrivateObjectStorageProvider,
    options: DataAccessExportCleanupOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.leaseMs =
      options.leaseMs ?? DEFAULT_DATA_ACCESS_EXPORT_CLEANUP_LEASE_MS;
    if (!Number.isInteger(this.leaseMs) || this.leaseMs < 1_000) {
      throw new Error('Data-access export cleanup lease is invalid');
    }
  }

  async cleanupDueBatch(
    limit = 25,
  ): Promise<DataAccessExportCleanupBatchResult> {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_DATA_ACCESS_EXPORT_CLEANUP_BATCH
    ) {
      throw new Error('Data-access export cleanup batch limit is invalid');
    }

    const result: DataAccessExportCleanupBatchResult = {
      claimed: 0,
      completed: 0,
      failed: 0,
    };

    for (let index = 0; index < limit; index += 1) {
      const now = this.now();
      const claim = await this.operations.claimNextDue(
        randomUUID(),
        now,
        new Date(now.getTime() + this.leaseMs),
      );
      if (!claim) break;
      result.claimed += 1;
      if (await this.processClaim(claim)) result.completed += 1;
      else result.failed += 1;
    }

    return result;
  }

  private async processClaim(
    claim: ClaimedDataAccessExportCleanup,
  ): Promise<boolean> {
    const claimToken = claim.operation.claimToken;
    if (!claimToken) return false;

    if (claim.artifact.state === 'deleted') {
      return this.operations.completeClaimAfterStorageDeletion(
        claim.operation,
        claimToken,
        this.now(),
      );
    }

    try {
      assertPrivateDataAccessExportObjectKey(claim.artifact.objectKey);
      await this.storage.deletePrivateObject(claim.artifact.objectKey);
    } catch {
      await this.operations.releaseClaim({
        operation: claim.operation,
        claimToken,
        errorCode: 'DATA_ACCESS_EXPORT_PRIVATE_STORAGE_UNAVAILABLE',
        now: this.now(),
      });
      return false;
    }

    return this.operations.completeClaimAfterStorageDeletion(
      claim.operation,
      claimToken,
      this.now(),
    );
  }
}
