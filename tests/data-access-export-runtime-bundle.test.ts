import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { createDataAccessExportRuntimeBundle } from '../src/privacy/data-access-export-runtime-bundle.js';

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

describe('data-access export runtime bundle', () => {
  it('constructs all export runtime boundaries lazily', () => {
    const storage = createStorage();
    const now = vi.fn(() => new Date('2026-08-08T23:05:00.000Z'));
    const bundle = createDataAccessExportRuntimeBundle({
      db: {} as Database,
      storage,
      now,
      retentionMs: 60 * 60 * 1000,
      cleanupLeaseMs: 30_000,
    });

    expect(bundle.routeOptions.consumeAttempt).toEqual(expect.any(Function));
    expect(bundle.routeOptions.convergePreparedExport).toEqual(
      expect.any(Function),
    );
    expect(bundle.deliveryRuntime.getStatus).toEqual(expect.any(Function));
    expect(bundle.deliveryRuntime.issueGrant).toEqual(expect.any(Function));
    expect(bundle.deliveryRuntime.download).toEqual(expect.any(Function));
    expect(bundle.cleanupRuntime.cleanupDueBatch).toEqual(expect.any(Function));

    expect(now).not.toHaveBeenCalled();
    expect(storage.headPrivateObject).not.toHaveBeenCalled();
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });
});
