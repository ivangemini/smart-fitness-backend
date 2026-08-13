import type { LabDocumentExtractionProvider } from '../../modules/labs/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { LabProcessingJobRepository } from '../../repositories/lab-processing-job-repository.js';
import type { LabRepository } from '../../repositories/lab-repository.js';
import { LabExtractionService } from './lab-extraction-service.js';

export type LabProcessingWorkerResult =
  | { processed: false }
  | { processed: true; jobId: string; status: 'succeeded' | 'failed' };

export class LabProcessingWorker {
  constructor(
    private readonly jobs: LabProcessingJobRepository,
    private readonly labs: LabRepository,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly extractionProvider: LabDocumentExtractionProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async runOnce(): Promise<LabProcessingWorkerResult> {
    const now = this.now();
    const candidates = await this.jobs.listAvailableQueuedJobs(now, 10);

    for (const candidate of candidates) {
      const claimed = await this.jobs.claimQueuedJob(candidate.id, this.now());
      if (!claimed) continue;

      try {
        if (claimed.kind !== 'extract') {
          await this.jobs.failJob(
            claimed.id,
            'unsupported_job_kind',
            this.now(),
          );
          return { processed: true, jobId: claimed.id, status: 'failed' };
        }

        const document = await this.jobs.getDocumentForJob(claimed.documentId);
        if (!document) {
          await this.jobs.failJob(claimed.id, 'document_missing', this.now());
          return { processed: true, jobId: claimed.id, status: 'failed' };
        }

        const extraction = new LabExtractionService(
          this.labs,
          this.storage,
          this.extractionProvider,
          this.now,
        );
        await extraction.processUploadedDocument(document.userId, document.id);
        await this.jobs.completeJob(claimed.id, this.now());
        return { processed: true, jobId: claimed.id, status: 'succeeded' };
      } catch {
        await this.jobs
          .failJob(claimed.id, 'extraction_failed', this.now())
          .catch(() => null);
        return { processed: true, jobId: claimed.id, status: 'failed' };
      }
    }

    return { processed: false };
  }
}
