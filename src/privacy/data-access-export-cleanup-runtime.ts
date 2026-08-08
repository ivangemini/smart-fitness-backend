import type { Database } from '../db/client.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { DataAccessExportCleanupOperationRepository } from '../repositories/data-access-export-cleanup-operation-repository.js';
import {
  DataAccessExportCleanupService,
  type DataAccessExportCleanupBatchResult,
  type DataAccessExportCleanupOperationStore,
  type DataAccessExportCleanupOptions,
} from '../services/data-access-export-cleanup/index.js';

export type DataAccessExportCleanupRuntime = {
  cleanupDueBatch(limit?: number): Promise<DataAccessExportCleanupBatchResult>;
};

export type DataAccessExportCleanupRuntimeDependencies = {
  operations: DataAccessExportCleanupOperationStore;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  leaseMs?: number;
};

export const createDataAccessExportCleanupRuntimeFromDependencies = (
  dependencies: DataAccessExportCleanupRuntimeDependencies,
): DataAccessExportCleanupRuntime => {
  const options: DataAccessExportCleanupOptions = {
    ...(dependencies.now ? { now: dependencies.now } : {}),
    ...(dependencies.leaseMs !== undefined
      ? { leaseMs: dependencies.leaseMs }
      : {}),
  };
  const service = new DataAccessExportCleanupService(
    dependencies.operations,
    dependencies.storage,
    options,
  );

  return {
    cleanupDueBatch: (limit?: number) => service.cleanupDueBatch(limit),
  };
};

export const createDataAccessExportCleanupRuntime = (input: {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  leaseMs?: number;
}): DataAccessExportCleanupRuntime =>
  createDataAccessExportCleanupRuntimeFromDependencies({
    operations: new DataAccessExportCleanupOperationRepository(input.db),
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.leaseMs !== undefined ? { leaseMs: input.leaseMs } : {}),
  });
