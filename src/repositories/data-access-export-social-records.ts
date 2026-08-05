import { ValidationRepositoryError } from '../lib/repository-errors.js';
import type { ParsedSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';

export const DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS = 1_000 as const;

export type DataAccessExportSocialProfileRecord = {
  username: string;
  displayName: string;
  bio: string | null;
  visibility: 'public' | 'private';
  createdAt: Date;
  updatedAt: Date;
} | null;

export type DataAccessExportSocialPostRecord = {
  snapshot: ParsedSocialWorkoutSnapshot;
  caption: string | null;
  createdAt: Date;
};

export type DataAccessExportSocialOwnedContentRecords = {
  profile: DataAccessExportSocialProfileRecord;
  authoredPosts: readonly DataAccessExportSocialPostRecord[];
};

export const assertSocialExportBound = (
  actual: number,
  maximum: number,
  field: string,
): void => {
  if (actual <= maximum) return;
  throw new ValidationRepositoryError(
    'Data export social record limit exceeded',
    {
      [field]: maximum,
    },
  );
};

export const invalidSocialExportData = (
  recordKind: string,
): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed social export data', { recordKind });
