import type { Database } from '../db/client.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { DataAccessExportDeliveryRepository } from '../repositories/data-access-export-delivery-repository.js';
import { DataAccessExportRuntimeRepository } from '../repositories/data-access-export-runtime-repository.js';
import {
  DataAccessExportDeliveryRuntimeService,
  type DataAccessExportRuntimeArtifactStore,
  type DataAccessExportRuntimeDeliveryStore,
} from './data-access-export-delivery-runtime.js';

export type DataAccessExportDeliveryRuntimeDependencies = {
  artifacts: DataAccessExportRuntimeArtifactStore;
  deliveryState: DataAccessExportRuntimeDeliveryStore;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
};

export const createDataAccessExportDeliveryRuntimeFromDependencies = (
  dependencies: DataAccessExportDeliveryRuntimeDependencies,
): DataAccessExportDeliveryRuntimeService =>
  new DataAccessExportDeliveryRuntimeService(
    dependencies.artifacts,
    dependencies.deliveryState,
    dependencies.storage,
    dependencies.now,
  );

export const createDataAccessExportDeliveryRuntime = (input: {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
}): DataAccessExportDeliveryRuntimeService =>
  createDataAccessExportDeliveryRuntimeFromDependencies({
    artifacts: new DataAccessExportRuntimeRepository(input.db),
    deliveryState: new DataAccessExportDeliveryRepository(input.db),
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
  });
