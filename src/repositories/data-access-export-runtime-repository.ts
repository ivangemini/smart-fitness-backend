import { and, eq } from 'drizzle-orm';

import { dataAccessExportArtifacts } from '../schema/data-access-export-delivery.js';
import { dataAccessExportRequests } from '../schema/data-access-export-requests.js';
import { BaseRepository } from './base.js';

export type OwnedDataAccessExportArtifactRecord = {
  artifact: typeof dataAccessExportArtifacts.$inferSelect;
  requestReference: string;
};

export class DataAccessExportRuntimeRepository extends BaseRepository {
  async getOwnedArtifactRecord(
    userId: string,
    artifactReference: string,
  ): Promise<OwnedDataAccessExportArtifactRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          artifact: dataAccessExportArtifacts,
          requestReference: dataAccessExportRequests.requestReference,
        })
        .from(dataAccessExportArtifacts)
        .innerJoin(
          dataAccessExportRequests,
          eq(dataAccessExportRequests.id, dataAccessExportArtifacts.requestId),
        )
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            eq(dataAccessExportRequests.userId, userId),
            eq(dataAccessExportArtifacts.artifactReference, artifactReference),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned data-access export runtime artifact');
  }
}
