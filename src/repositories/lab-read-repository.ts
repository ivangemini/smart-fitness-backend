import { and, asc, desc, eq } from 'drizzle-orm';

import {
  labResults,
  type LabResultRow,
} from '../schema/labs.js';
import { BaseRepository } from './base.js';

const LATEST_SCAN_LIMIT = 2_000;
const DEFAULT_DOCUMENT_RESULT_LIMIT = 5_000;

export class LabReadRepository extends BaseRepository {
  async listLatestMarkers(
    userId: string,
    limit = 100,
  ): Promise<LabResultRow[]> {
    return this.execute(async () => {
      const rows = await this.db
        .select()
        .from(labResults)
        .where(eq(labResults.userId, userId))
        .orderBy(
          desc(labResults.collectedAt),
          desc(labResults.createdAt),
          desc(labResults.id),
        )
        .limit(LATEST_SCAN_LIMIT);

      const latest: LabResultRow[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(row.markerId)) continue;
        seen.add(row.markerId);
        latest.push(row);
        if (latest.length >= limit) break;
      }
      return latest;
    }, 'Failed to load latest Lab markers');
  }

  async listMarkerHistory(input: {
    userId: string;
    markerId: string;
    limit?: number;
  }): Promise<LabResultRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labResults)
          .where(
            and(
              eq(labResults.userId, input.userId),
              eq(labResults.markerId, input.markerId),
            ),
          )
          .orderBy(asc(labResults.collectedAt), asc(labResults.id))
          .limit(input.limit ?? 200),
      'Failed to load Lab marker history',
    );
  }

  async listDocumentResults(input: {
    userId: string;
    documentId: string;
    limit?: number;
  }): Promise<LabResultRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labResults)
          .where(
            and(
              eq(labResults.userId, input.userId),
              eq(labResults.documentId, input.documentId),
            ),
          )
          .orderBy(asc(labResults.markerId), asc(labResults.id))
          .limit(input.limit ?? DEFAULT_DOCUMENT_RESULT_LIMIT),
      'Failed to load Lab document results',
    );
  }
}
