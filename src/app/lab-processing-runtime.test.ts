import { describe, expect, it } from 'vitest';

import type { RepositoryDb } from '../db/repository.js';
import type { LabDocumentExtractionProvider } from '../modules/labs/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { createLabProcessingRuntime } from './lab-processing-runtime.js';

const db = {} as RepositoryDb;
const storage = {} as PrivateObjectStorageProvider;
const extraction: LabDocumentExtractionProvider = {
  async extract() {
    return { provider: 'test', results: [] };
  },
};

describe('Labs processing runtime', () => {
  it('stays unavailable when storage or extraction is missing', async () => {
    const withoutStorage = createLabProcessingRuntime({
      db,
      extractionProvider: extraction,
    });
    const withoutExtraction = createLabProcessingRuntime({
      db,
      objectStorageProvider: storage,
    });

    expect(withoutStorage.available).toBe(false);
    expect(withoutExtraction.available).toBe(false);
    await expect(withoutStorage.runOnce()).resolves.toEqual({
      processed: false,
    });
  });

  it('becomes available only when both processing dependencies are supplied', () => {
    const runtime = createLabProcessingRuntime({
      db,
      objectStorageProvider: storage,
      extractionProvider: extraction,
    });

    expect(runtime.available).toBe(true);
  });
});
