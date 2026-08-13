import { and, asc, eq, lte, sql } from 'drizzle-orm';

import type { RepositoryDb } from '../db/repository.js';
import {
  labDocuments,
  labProcessingJobs,
  type LabDocumentRow,
  type LabProcessingJobRow,
} from '../schema/labs.js';
import { BaseRepository } from './base.js';

export class LabProcessingJobRepository extends BaseRepository {
  constructor(db: RepositoryDb) {
    super(db);
  }

  async listAvailableQueuedJobs(
    now: Date,
    limit = 25,
  ): Promise<LabProcessingJobRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labProcessingJobs)
          .where(
            and(
              eq(labProcessingJobs.status, 'queued'),
              lte(labProcessingJobs.availableAt, now),
            ),
          )
          .orderBy(
            asc(labProcessingJobs.availableAt),
            asc(labProcessingJobs.createdAt),
            asc(labProcessingJobs.id),
          )
          .limit(limit),
      'Failed to list available Lab processing jobs',
    );
  }

  async claimQueuedJob(
    jobId: string,
    now: Date,
  ): Promise<LabProcessingJobRow | null> {
    return this.execute(async () => {
      const [claimed] = await this.db
        .update(labProcessingJobs)
        .set({
          status: 'running',
          attempt: sql`${labProcessingJobs.attempt} + 1`,
          lockedAt: now,
          errorCode: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(labProcessingJobs.id, jobId),
            eq(labProcessingJobs.status, 'queued'),
            lte(labProcessingJobs.availableAt, now),
          ),
        )
        .returning();
      return claimed ?? null;
    }, 'Failed to claim Lab processing job');
  }

  async completeJob(
    jobId: string,
    now: Date,
  ): Promise<LabProcessingJobRow | null> {
    return this.execute(async () => {
      const [completed] = await this.db
        .update(labProcessingJobs)
        .set({
          status: 'succeeded',
          completedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(labProcessingJobs.id, jobId),
            eq(labProcessingJobs.status, 'running'),
          ),
        )
        .returning();
      return completed ?? null;
    }, 'Failed to complete Lab processing job');
  }

  async failJob(
    jobId: string,
    errorCode: string,
    now: Date,
  ): Promise<LabProcessingJobRow | null> {
    return this.execute(async () => {
      const [failed] = await this.db
        .update(labProcessingJobs)
        .set({
          status: 'failed',
          errorCode: errorCode.slice(0, 80),
          completedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(labProcessingJobs.id, jobId),
            eq(labProcessingJobs.status, 'running'),
          ),
        )
        .returning();
      return failed ?? null;
    }, 'Failed to fail Lab processing job');
  }

  async getDocumentForJob(documentId: string): Promise<LabDocumentRow | null> {
    return this.execute(async () => {
      const [document] = await this.db
        .select()
        .from(labDocuments)
        .where(eq(labDocuments.id, documentId))
        .limit(1);
      return document ?? null;
    }, 'Failed to load Lab document for processing job');
  }
}
