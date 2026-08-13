import { and, eq } from 'drizzle-orm';

import { labInterpretationRuns } from '../schema/lab-interpretation-runs.js';
import { BaseRepository } from './base.js';

export class LabInterpretationRunRepository extends BaseRepository {
  async start(input: {
    userId: string;
    documentId: string;
    contextVersion: number;
    inputMarkerCount: number;
    previousDocumentId: string | null;
    now: Date;
  }) {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(labInterpretationRuns)
        .values({
          userId: input.userId,
          documentId: input.documentId,
          status: 'started',
          contextVersion: input.contextVersion,
          inputMarkerCount: input.inputMarkerCount,
          previousDocumentId: input.previousDocumentId,
          createdAt: input.now,
        })
        .returning();
      return row!;
    }, 'Failed to start Lab interpretation audit');
  }

  async succeed(input: {
    runId: string;
    userId: string;
    provider: string;
    model: string;
    outputVersion: number;
    findingCount: number;
    latencyMs: number;
    inputTokens?: number;
    outputTokens?: number;
    now: Date;
  }) {
    return this.execute(async () => {
      const [row] = await this.db
        .update(labInterpretationRuns)
        .set({
          status: 'succeeded',
          provider: input.provider,
          model: input.model,
          outputVersion: input.outputVersion,
          findingCount: input.findingCount,
          latencyMs: input.latencyMs,
          inputTokens: input.inputTokens,
          outputTokens: input.outputTokens,
          completedAt: input.now,
        })
        .where(
          and(
            eq(labInterpretationRuns.id, input.runId),
            eq(labInterpretationRuns.userId, input.userId),
            eq(labInterpretationRuns.status, 'started'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to complete Lab interpretation audit');
  }

  async fail(input: {
    runId: string;
    userId: string;
    errorCode: string;
    now: Date;
  }) {
    return this.execute(async () => {
      const [row] = await this.db
        .update(labInterpretationRuns)
        .set({
          status: 'failed',
          errorCode: input.errorCode,
          completedAt: input.now,
        })
        .where(
          and(
            eq(labInterpretationRuns.id, input.runId),
            eq(labInterpretationRuns.userId, input.userId),
            eq(labInterpretationRuns.status, 'started'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to record Lab interpretation failure');
  }
}
