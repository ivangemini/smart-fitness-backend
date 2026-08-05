import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { assertNonEmptyString, ValidationRepositoryError } from '../lib/repository-errors.js';
import { devices } from '../schema/devices.js';
import { fitnessProfiles } from '../schema/fitness/fitness-profiles.js';
import { users } from '../schema/users.js';

export const DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES = 50 as const;

export type DataAccessExportAccountRecord = {
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportDeviceRecord = {
  deviceName: string;
  platform: string;
  appVersion: string;
  createdAt: Date;
};

export type DataAccessExportFitnessProfileRecord = {
  dateOfBirth: Date | null;
  calculationSex: string | null;
  heightCm: number | null;
  goal: string | null;
  activityLevel: string | null;
  trainingExperience: string | null;
  trainingDaysPerWeek: number | null;
  targetWeightKg: number | null;
  targetWeeklyWeightChangeKg: number | null;
};

export type DataAccessExportProfileRecords = {
  account: DataAccessExportAccountRecord;
  devices: readonly DataAccessExportDeviceRecord[];
  fitnessProfile: DataAccessExportFitnessProfileRecord | null;
};

export class DataAccessExportProfileRepository extends BaseRepository {
  async loadForUser(userId: string): Promise<DataAccessExportProfileRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );

          const [account] = await transaction
            .select({
              email: users.email,
              displayName: users.displayName,
              avatarUrl: users.avatarUrl,
              createdAt: users.createdAt,
              updatedAt: users.updatedAt,
            })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);

          if (!account) return null;

          const deviceRows = await transaction
            .select({
              deviceName: devices.deviceName,
              platform: devices.platform,
              appVersion: devices.appVersion,
              createdAt: devices.createdAt,
            })
            .from(devices)
            .where(
              and(
                eq(devices.userId, ownerUserId),
                isNull(devices.deletedAt),
              ),
            )
            .orderBy(
              asc(devices.createdAt),
              asc(devices.deviceName),
              asc(devices.platform),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES + 1);

          if (deviceRows.length > DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES) {
            throw new ValidationRepositoryError(
              'Data export profile device limit exceeded',
              { maxDevices: DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES },
            );
          }

          const [fitnessProfile] = await transaction
            .select({
              dateOfBirth: fitnessProfiles.dateOfBirth,
              calculationSex: fitnessProfiles.calculationSex,
              heightCm: fitnessProfiles.heightCm,
              goal: fitnessProfiles.goal,
              activityLevel: fitnessProfiles.activityLevel,
              trainingExperience: fitnessProfiles.trainingExperience,
              trainingDaysPerWeek: fitnessProfiles.trainingDaysPerWeek,
              targetWeightKg: fitnessProfiles.targetWeightKg,
              targetWeeklyWeightChangeKg:
                fitnessProfiles.targetWeeklyWeightChangeKg,
            })
            .from(fitnessProfiles)
            .where(
              and(
                eq(fitnessProfiles.userId, ownerUserId),
                isNull(fitnessProfiles.deletedAt),
              ),
            )
            .limit(1);

          return {
            account,
            devices: deviceRows,
            fitnessProfile: fitnessProfile ?? null,
          };
        }),
      'Failed to load data export profile projection',
    );
  }
}
