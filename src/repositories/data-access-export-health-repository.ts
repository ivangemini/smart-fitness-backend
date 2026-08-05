import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { recoveryCheckIns } from '../schema/fitness/recovery-check-ins.js';
import { userLimitations } from '../schema/fitness/user-limitations.js';
import { users } from '../schema/users.js';

export const DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS = 500 as const;

export type DataAccessExportLimitationRecord = {
  kind: string;
  bodyRegion: string;
  side: string;
  severity: string;
  status: string;
  trainingImpact: string;
  movementPatterns: readonly string[];
  onsetDate: Date | null;
  resolvedDate: Date | null;
  notes: string | null;
  createdAt: Date;
};

export type DataAccessExportRecoveryCheckInRecord = {
  recordedAt: Date;
  sleepDurationHours: number | null;
  sleepQuality: number | null;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  painInterference: number | null;
  readiness: number | null;
  notes: string | null;
  createdAt: Date;
};

export type DataAccessExportHealthRecords = {
  limitations: readonly DataAccessExportLimitationRecord[];
  recoveryCheckIns: readonly DataAccessExportRecoveryCheckInRecord[];
};

export class DataAccessExportHealthRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportHealthRecords | null> {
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

          const limitations = await transaction
            .select({
              kind: userLimitations.kind,
              bodyRegion: userLimitations.bodyRegion,
              side: userLimitations.side,
              severity: userLimitations.severity,
              status: userLimitations.status,
              trainingImpact: userLimitations.trainingImpact,
              movementPatterns: userLimitations.movementPatterns,
              onsetDate: userLimitations.onsetDate,
              resolvedDate: userLimitations.resolvedDate,
              notes: userLimitations.notes,
              createdAt: userLimitations.createdAt,
            })
            .from(userLimitations)
            .where(
              and(
                eq(userLimitations.userId, ownerUserId),
                isNull(userLimitations.deletedAt),
              ),
            )
            .orderBy(
              asc(userLimitations.createdAt),
              asc(userLimitations.kind),
              asc(userLimitations.bodyRegion),
              asc(userLimitations.side),
              asc(userLimitations.status),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS + 1);

          if (
            limitations.length > DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS
          ) {
            throw new ValidationRepositoryError(
              'Data export limitation record limit exceeded',
              {
                maxLimitationRecords:
                  DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS,
              },
            );
          }

          const recoveryRows = await transaction
            .select({
              recordedAt: recoveryCheckIns.recordedAt,
              sleepDurationHours: recoveryCheckIns.sleepDurationHours,
              sleepQuality: recoveryCheckIns.sleepQuality,
              fatigue: recoveryCheckIns.fatigue,
              soreness: recoveryCheckIns.soreness,
              stress: recoveryCheckIns.stress,
              painInterference: recoveryCheckIns.painInterference,
              readiness: recoveryCheckIns.readiness,
              notes: recoveryCheckIns.notes,
              createdAt: recoveryCheckIns.createdAt,
            })
            .from(recoveryCheckIns)
            .where(
              and(
                eq(recoveryCheckIns.userId, ownerUserId),
                isNull(recoveryCheckIns.deletedAt),
              ),
            )
            .orderBy(
              asc(recoveryCheckIns.recordedAt),
              asc(recoveryCheckIns.createdAt),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS + 1);

          if (
            recoveryRows.length > DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS
          ) {
            throw new ValidationRepositoryError(
              'Data export recovery check-in limit exceeded',
              {
                maxRecoveryCheckIns:
                  DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS,
              },
            );
          }

          return {
            limitations,
            recoveryCheckIns: recoveryRows,
          };
        }),
      'Failed to load data export health projection',
    );
  }
}
