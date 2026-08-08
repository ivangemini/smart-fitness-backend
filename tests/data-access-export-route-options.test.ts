import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { createDataAccessExportRouteOptions } from '../src/routes/privacy/data-access-export-route-options.js';

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

describe('data-access export preparation route options composition', () => {
  it('constructs the durable attempt and generation boundaries without executing them', () => {
    const storage = createStorage();
    const now = vi.fn(() => new Date('2026-08-08T22:45:00.000Z'));
    const options = createDataAccessExportRouteOptions({
      db: {} as Database,
      storage,
      now,
      retentionMs: 60 * 60 * 1000,
    });

    expect(options.consumeAttempt).toEqual(expect.any(Function));
    expect(options.convergePreparedExport).toEqual(expect.any(Function));
    expect(options.persistAudit).toBeUndefined();
    expect(now).not.toHaveBeenCalled();
    expect(storage.getPrivateObject).not.toHaveBeenCalled();
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });
});
