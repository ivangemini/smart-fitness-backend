import { sql } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import type { RepositoryDb } from '../db/repository.js';
import { DataAccessExportRequestRepository } from '../repositories/data-access-export-request-repository.js';
import type { DataAccessExportProjectionLoaders } from './data-access-export-assembly.js';
import {
  buildCommittedDataAccessExportArtifact,
  type DataAccessExportCommittedArtifactBuildResult,
} from './data-access-export-committed-artifact.js';

export type DataAccessExportSnapshotProjectionLoaderFactory = (
  snapshotDb: RepositoryDb,
) => DataAccessExportProjectionLoaders;

export const createSharedSnapshotDataAccessExportArtifactBuilder =
  (input: {
    db: Database;
    createProjectionLoaders: DataAccessExportSnapshotProjectionLoaderFactory;
    maxSerializedBytes?: number | undefined;
  }) =>
  async (request: {
    authenticatedUserId: string;
    requestReference: string;
  }): Promise<DataAccessExportCommittedArtifactBuildResult> => {
    const authenticatedUserId = request.authenticatedUserId.trim();
    const requestReference = request.requestReference.trim();
    if (!authenticatedUserId || !requestReference) {
      return { status: 'blocked', code: 'committed_request_invalid' };
    }

    return input.db.transaction(async (transaction) => {
      const snapshotDb = transaction as unknown as RepositoryDb;
      await snapshotDb.execute(
        sql`set transaction isolation level repeatable read read only`,
      );

      return buildCommittedDataAccessExportArtifact({
        authenticatedUserId,
        requestReference,
        requests: new DataAccessExportRequestRepository(snapshotDb),
        loaders: input.createProjectionLoaders(snapshotDb),
        ...(input.maxSerializedBytes !== undefined
          ? { maxSerializedBytes: input.maxSerializedBytes }
          : {}),
      });
    });
  };
