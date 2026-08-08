import { sql } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import type { RepositoryDb } from '../db/repository.js';
import { DataAccessExportCoachRepository } from '../repositories/data-access-export-coach-repository.js';
import { DataAccessExportHealthRepository } from '../repositories/data-access-export-health-repository.js';
import { DataAccessExportNutritionRepository } from '../repositories/data-access-export-nutrition-repository.js';
import { DataAccessExportProfileRepository } from '../repositories/data-access-export-profile-repository.js';
import { DataAccessExportProgressRepository } from '../repositories/data-access-export-progress-repository.js';
import { DataAccessExportRequestRepository } from '../repositories/data-access-export-request-repository.js';
import { DataAccessExportSocialCompleteRepository } from '../repositories/data-access-export-social-complete-repository.js';
import { DataAccessExportWorkoutsRepository } from '../repositories/data-access-export-workouts-repository.js';
import {
  buildCommittedDataAccessExportArtifact,
  type DataAccessExportCommittedArtifactBuildResult,
} from './data-access-export-committed-artifact.js';
import { createDataAccessExportProjectionLoaders } from './data-access-export-generation-runtime.js';

export const createSharedSnapshotDataAccessExportArtifactBuilder = (input: {
  db: Database;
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

      const snapshotOptions = { snapshotMode: 'existing_snapshot' } as const;
      const loaders = createDataAccessExportProjectionLoaders({
        profile: new DataAccessExportProfileRepository(
          snapshotDb,
          snapshotOptions,
        ),
        workouts: new DataAccessExportWorkoutsRepository(
          snapshotDb,
          snapshotOptions,
        ),
        nutrition: new DataAccessExportNutritionRepository(
          snapshotDb,
          snapshotOptions,
        ),
        progress: new DataAccessExportProgressRepository(
          snapshotDb,
          snapshotOptions,
        ),
        health: new DataAccessExportHealthRepository(
          snapshotDb,
          snapshotOptions,
        ),
        coach: new DataAccessExportCoachRepository(snapshotDb, snapshotOptions),
        social: new DataAccessExportSocialCompleteRepository(
          snapshotDb,
          snapshotOptions,
        ),
      });

      return buildCommittedDataAccessExportArtifact({
        authenticatedUserId,
        requestReference,
        requests: new DataAccessExportRequestRepository(snapshotDb),
        loaders,
        ...(input.maxSerializedBytes !== undefined
          ? { maxSerializedBytes: input.maxSerializedBytes }
          : {}),
      });
    });
  };
