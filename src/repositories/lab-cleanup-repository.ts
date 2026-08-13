import { asc, eq } from 'drizzle-orm';

import { labDocuments } from '../schema/labs.js';
import { BaseRepository } from './base.js';

export type LabCleanupObject = {
  documentId: string;
  objectKey: string;
};

export class LabCleanupRepository extends BaseRepository {
  async listOwnedObjectKeys(userId: string): Promise<LabCleanupObject[]> {
    return this.execute(
      () =>
        this.db
          .select({
            documentId: labDocuments.id,
            objectKey: labDocuments.objectKey,
          })
          .from(labDocuments)
          .where(eq(labDocuments.userId, userId))
          .orderBy(asc(labDocuments.createdAt), asc(labDocuments.id)),
      'Failed to inventory Lab objects for account cleanup',
    );
  }
}
