import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  createDataAccessExportCleanupRuntime,
  createDataAccessExportCleanupRuntimeFromDependencies,
} from '../src/privacy/data-access-export-cleanup-runtime.js';
import type { DataAccessExportCleanupOperationStore } from '../src/services/data-access-export-cleanup/index.js';

const NOW = new Date('2026-08-08T22:30:00.000Z');

const createOperations = (): DataAccessExportCleanupOperationStore => ({
  claimNextDue: vi.fn().mockResolvedValue(null),
  releaseClaim: vi.fn().mockResolvedValue(true),
  completeClaimAfterStorageDeletion: vi.fn().mockResolvedValue(true),
});

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

describe('data-access export cleanup runtime composition', () => {
  it('is lazy and forwards the configured lease boundary to cleanup claims', async () => {
    const operations = createOperations();
    const storage = createStorage();
    const runtime = createDataAccessExportCleanupRuntimeFromDependencies({
      operations,
      storage,
      now: () => NOW,
      leaseMs: 30_000,
    });

    expect(operations.claimNextDue).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();

    await expect(runtime.cleanupDueBatch(7)).resolves.toEqual({
      claimed: 0,
      completed: 0,
      failed: 0,
    });
    expect(operations.claimNextDue).toHaveBeenCalledTimes(1);
    expect(operations.claimNextDue).toHaveBeenCalledWith(
      expect.any(String),
      NOW,
      new Date(NOW.getTime() + 30_000),
    );
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('preserves cleanup-service batch and lease validation', async () => {
    const operations = createOperations();
    const storage = createStorage();
    const runtime = createDataAccessExportCleanupRuntimeFromDependencies({
      operations,
      storage,
      now: () => NOW,
    });

    await expect(runtime.cleanupDueBatch(0)).rejects.toThrow(
      'Data-access export cleanup batch limit is invalid',
    );
    await expect(runtime.cleanupDueBatch(101)).rejects.toThrow(
      'Data-access export cleanup batch limit is invalid',
    );
    expect(() =>
      createDataAccessExportCleanupRuntimeFromDependencies({
        operations,
        storage,
        leaseMs: 999,
      }),
    ).toThrow('Data-access export cleanup lease is invalid');
  });

  it('constructs the database-backed runtime without starting cleanup work', () => {
    const storage = createStorage();
    const runtime = createDataAccessExportCleanupRuntime({
      db: {} as Database,
      storage,
    });

    expect(runtime.cleanupDueBatch).toEqual(expect.any(Function));
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });
});
