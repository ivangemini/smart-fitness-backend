import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  createDataAccessExportDeliveryRuntime,
  createDataAccessExportDeliveryRuntimeFromDependencies,
} from '../src/privacy/data-access-export-delivery-runtime-composition.js';
import type {
  DataAccessExportRuntimeArtifactStore,
  DataAccessExportRuntimeDeliveryStore,
} from '../src/privacy/data-access-export-delivery-runtime.js';

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

describe('data-access export delivery runtime composition', () => {
  it(
    'is lazy and preserves the injected owner-scoped artifact store',
    async () => {
      const artifacts: DataAccessExportRuntimeArtifactStore = {
        getOwnedArtifactRecord: vi.fn().mockResolvedValue(null),
      };
      const deliveryState: DataAccessExportRuntimeDeliveryStore = {
        persistDownloadGrant: vi.fn(),
        getOwnedDownloadGrantByTokenHash: vi.fn(),
      };
      const storage = createStorage();
      const runtime = createDataAccessExportDeliveryRuntimeFromDependencies({
        artifacts,
        deliveryState,
        storage,
      });

      expect(artifacts.getOwnedArtifactRecord).not.toHaveBeenCalled();
      expect(deliveryState.persistDownloadGrant).not.toHaveBeenCalled();
      expect(storage.getPrivateObject).not.toHaveBeenCalled();

      const userId = randomUUID();
      const artifactReference = randomUUID();
      await expect(
        runtime.getStatus(userId, artifactReference),
      ).resolves.toEqual({
        status: 'not_found',
      });
      expect(artifacts.getOwnedArtifactRecord).toHaveBeenCalledWith(
        userId,
        artifactReference,
      );
      expect(deliveryState.persistDownloadGrant).not.toHaveBeenCalled();
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
    },
  );

  it(
    'constructs the database-backed runtime without starting delivery work',
    () => {
      const storage = createStorage();
      const runtime = createDataAccessExportDeliveryRuntime({
        db: {} as Database,
        storage,
      });

      expect(runtime.getStatus).toEqual(expect.any(Function));
      expect(runtime.issueGrant).toEqual(expect.any(Function));
      expect(runtime.download).toEqual(expect.any(Function));
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
      expect(storage.putPrivateObject).not.toHaveBeenCalled();
      expect(storage.deletePrivateObject).not.toHaveBeenCalled();
    },
  );
});
