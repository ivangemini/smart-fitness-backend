import { and, eq } from 'drizzle-orm';

import {
  labDocuments,
  labProcessingJobs,
  type LabDocumentRow,
} from '../schema/labs.js';
import { BaseRepository } from './base.js';

export class LabLifecycleRepository extends BaseRepository {
  async retryFailedExtraction(input: {
    userId: string;
    documentId: string;
    now: Date;
  }): Promise<LabDocumentRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [document] = await db
            .update(labDocuments)
            .set({
              status: 'uploaded',
              failureCode: null,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, 'failed'),
              ),
            )
            .returning();
          if (!document) return null;

          await db.insert(labProcessingJobs).values({
            documentId: document.id,
            kind: 'extract',
            status: 'queued',
            availableAt: input.now,
            createdAt: input.now,
            updatedAt: input.now,
          });

          return document;
        }),
      'Failed to retry Lab extraction',
    );
  }
}
