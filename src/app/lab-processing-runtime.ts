import type { RepositoryDb } from '../db/repository.js';
import type { LabDocumentExtractionProvider } from '../modules/labs/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { LabProcessingJobRepository } from '../repositories/lab-processing-job-repository.js';
import { LabRepository } from '../repositories/lab-repository.js';
import {
  LabProcessingWorker,
  type LabProcessingWorkerResult,
} from '../services/labs/lab-processing-worker.js';

export type LabProcessingRuntime = {
  available: boolean;
  runOnce(): Promise<LabProcessingWorkerResult>;
};

export type CreateLabProcessingRuntimeOptions = {
  db: RepositoryDb;
  objectStorageProvider?: PrivateObjectStorageProvider;
  extractionProvider?: LabDocumentExtractionProvider;
  now?: () => Date;
};

export const createLabProcessingRuntime = (
  options: CreateLabProcessingRuntimeOptions,
): LabProcessingRuntime => {
  if (!options.objectStorageProvider || !options.extractionProvider) {
    return {
      available: false,
      async runOnce() {
        return { processed: false };
      },
    };
  }

  const worker = new LabProcessingWorker(
    new LabProcessingJobRepository(options.db),
    new LabRepository(options.db),
    options.objectStorageProvider,
    options.extractionProvider,
    options.now,
  );

  return {
    available: true,
    runOnce: () => worker.runOnce(),
  };
};
