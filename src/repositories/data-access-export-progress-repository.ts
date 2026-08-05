import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { bodyMeasurements } from '../schema/fitness/body-measurements.js';
import { weightHistory } from '../schema/fitness/weight-history.js';
import { users } from '../schema/users.js';

export const DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS = 500 as const;
export const DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS = 500 as const;

export type DataAccessExportWeightRecord = {
  measuredAt: Date;
  value: number;
  unit: string;
  source: string | null;
  notes: string | null;
  createdAt: Date;
};

export type DataAccessExportBodyMeasurementRecord = {
  measuredAt: Date;
  measurementType: string;
  bodyPart: string | null;
  value: number;
  unit: string;
  notes: string | null;
  createdAt: Date;
};

export type DataAccessExportProgressRecords = {
  weights: readonly DataAccessExportWeightRecord[];
  bodyMeasurements: readonly DataAccessExportBodyMeasurementRecord[];
};

export class DataAccessExportProgressRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportProgressRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );

          const [owner] = await transaction
            .select({ activeOwner: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);

          if (!owner) return null;

          const weights = await transaction
            .select({
              measuredAt: weightHistory.measuredAt,
              value: weightHistory.value,
              unit: weightHistory.unit,
              source: weightHistory.source,
              notes: weightHistory.notes,
              createdAt: weightHistory.createdAt,
            })
            .from(weightHistory)
            .where(
              and(
                eq(weightHistory.userId, ownerUserId),
                isNull(weightHistory.deletedAt),
              ),
            )
            .orderBy(
              asc(weightHistory.measuredAt),
              asc(weightHistory.createdAt),
              asc(weightHistory.value),
              asc(weightHistory.unit),
              asc(weightHistory.source),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS + 1);

          if (weights.length > DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS) {
            throw new ValidationRepositoryError(
              'Data export weight record limit exceeded',
              { maxWeightRecords: DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS },
            );
          }

          const measurementRows = await transaction
            .select({
              measuredAt: bodyMeasurements.measuredAt,
              measurementType: bodyMeasurements.measurementType,
              bodyPart: bodyMeasurements.bodyPart,
              value: bodyMeasurements.value,
              unit: bodyMeasurements.unit,
              notes: bodyMeasurements.notes,
              createdAt: bodyMeasurements.createdAt,
            })
            .from(bodyMeasurements)
            .where(
              and(
                eq(bodyMeasurements.userId, ownerUserId),
                isNull(bodyMeasurements.deletedAt),
              ),
            )
            .orderBy(
              asc(bodyMeasurements.measuredAt),
              asc(bodyMeasurements.createdAt),
              asc(bodyMeasurements.measurementType),
              asc(bodyMeasurements.bodyPart),
              asc(bodyMeasurements.value),
              asc(bodyMeasurements.unit),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS + 1);

          if (
            measurementRows.length >
            DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS
          ) {
            throw new ValidationRepositoryError(
              'Data export body measurement record limit exceeded',
              {
                maxBodyMeasurementRecords:
                  DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS,
              },
            );
          }

          return {
            weights,
            bodyMeasurements: measurementRows,
          };
        }),
      'Failed to load data export progress projection',
    );
  }
}
