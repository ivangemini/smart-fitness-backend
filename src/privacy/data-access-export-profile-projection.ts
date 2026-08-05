import type { DataAccessExportProfileRecords } from '../repositories/data-access-export-profile-repository.js';

export const DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID =
  'profile_and_account_metadata' as const;

export type DataAccessExportProfileProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID;
  account: {
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    createdAt: string;
    updatedAt: string;
  };
  devices: readonly {
    deviceName: string;
    platform: string;
    appVersion: string;
    registeredAt: string;
  }[];
  fitnessProfile: {
    dateOfBirth: string | null;
    calculationSex: string | null;
    heightCm: number | null;
    goal: string | null;
    activityLevel: string | null;
    trainingExperience: string | null;
    trainingDaysPerWeek: number | null;
    targetWeightKg: number | null;
    targetWeeklyWeightChangeKg: number | null;
  } | null;
};

const toDateOnly = (value: Date | null): string | null => {
  if (!value) return null;
  const year = value.getUTCFullYear().toString().padStart(4, '0');
  const month = (value.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = value.getUTCDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const projectDataAccessExportProfile = (
  records: DataAccessExportProfileRecords,
): DataAccessExportProfileProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID,
  account: {
    email: records.account.email,
    displayName: records.account.displayName,
    avatarUrl: records.account.avatarUrl,
    createdAt: records.account.createdAt.toISOString(),
    updatedAt: records.account.updatedAt.toISOString(),
  },
  devices: records.devices.map((device) => ({
    deviceName: device.deviceName,
    platform: device.platform,
    appVersion: device.appVersion,
    registeredAt: device.createdAt.toISOString(),
  })),
  fitnessProfile: records.fitnessProfile
    ? {
        dateOfBirth: toDateOnly(records.fitnessProfile.dateOfBirth),
        calculationSex: records.fitnessProfile.calculationSex,
        heightCm: records.fitnessProfile.heightCm,
        goal: records.fitnessProfile.goal,
        activityLevel: records.fitnessProfile.activityLevel,
        trainingExperience: records.fitnessProfile.trainingExperience,
        trainingDaysPerWeek: records.fitnessProfile.trainingDaysPerWeek,
        targetWeightKg: records.fitnessProfile.targetWeightKg,
        targetWeeklyWeightChangeKg:
          records.fitnessProfile.targetWeeklyWeightChangeKg,
      }
    : null,
});
