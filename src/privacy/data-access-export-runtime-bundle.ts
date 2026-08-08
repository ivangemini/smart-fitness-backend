import type { Database } from '../db/client.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import type { DataAccessExportRouteOptions } from '../routes/privacy/data-access-export-routes.js';
import { createDataAccessExportRouteOptions } from '../routes/privacy/data-access-export-route-options.js';
import {
  createDataAccessExportCleanupRuntime,
  type DataAccessExportCleanupRuntime,
} from './data-access-export-cleanup-runtime.js';
import {
  createDataAccessExportDeliveryRuntime,
} from './data-access-export-delivery-runtime-composition.js';
import type { DataAccessExportDeliveryRuntimeService } from './data-access-export-delivery-runtime.js';

export type DataAccessExportRuntimeBundle = {
  routeOptions: DataAccessExportRouteOptions;
  deliveryRuntime: DataAccessExportDeliveryRuntimeService;
  cleanupRuntime: DataAccessExportCleanupRuntime;
};

export type DataAccessExportRuntimeBundleInput = {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number;
  cleanupLeaseMs?: number;
};

export const createDataAccessExportRuntimeBundle = (
  input: DataAccessExportRuntimeBundleInput,
): DataAccessExportRuntimeBundle => ({
  routeOptions: createDataAccessExportRouteOptions({
    db: input.db,
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.retentionMs !== undefined
      ? { retentionMs: input.retentionMs }
      : {}),
  }),
  deliveryRuntime: createDataAccessExportDeliveryRuntime({
    db: input.db,
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
  }),
  cleanupRuntime: createDataAccessExportCleanupRuntime({
    db: input.db,
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.cleanupLeaseMs !== undefined
      ? { leaseMs: input.cleanupLeaseMs }
      : {}),
  }),
});
