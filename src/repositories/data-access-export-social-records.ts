import { ValidationRepositoryError } from '../lib/repository-errors.js';
import type { ParsedSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';

export const DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS = 2_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS = 1_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS = 1_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_RECEIVED_ENGAGEMENT = 20_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES = 15_000 as const;

export type DataAccessExportSocialCounterpartyRecord = {
  username: string;
  displayName: string;
} | null;

export type DataAccessExportSocialProfileRecord = {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  visibility: 'public' | 'private';
  createdAt: Date;
  updatedAt: Date;
} | null;

export type DataAccessExportSocialRelationshipRecord = {
  counterparty: DataAccessExportSocialCounterpartyRecord;
  createdAt: Date;
};

export type DataAccessExportSocialFollowRequestRecord =
  DataAccessExportSocialRelationshipRecord & {
    updatedAt: Date;
  };

export type DataAccessExportSocialPostRecord = {
  snapshot: ParsedSocialWorkoutSnapshot;
  caption: string | null;
  receivedReactionCount: number;
  receivedCommentCount: number;
  createdAt: Date;
};

export type DataAccessExportSocialReactionRecord = {
  targetPostAuthor: DataAccessExportSocialCounterpartyRecord;
  targetPostCreatedAt: Date;
  createdAt: Date;
};

export type DataAccessExportSocialCommentRecord =
  DataAccessExportSocialReactionRecord & {
    body: string;
  };

export type DataAccessExportSocialNotificationRecord = {
  actor: DataAccessExportSocialCounterpartyRecord;
  type:
    | 'follow_request'
    | 'follow_accepted'
    | 'workout_reaction'
    | 'workout_comment';
  targetPostCreatedAt: Date | null;
  readAt: Date | null;
  createdAt: Date;
};

export type DataAccessExportSocialRecords = {
  profile: DataAccessExportSocialProfileRecord;
  following: readonly DataAccessExportSocialRelationshipRecord[];
  followers: readonly DataAccessExportSocialRelationshipRecord[];
  sentFollowRequests: readonly DataAccessExportSocialFollowRequestRecord[];
  receivedFollowRequests: readonly DataAccessExportSocialFollowRequestRecord[];
  blocksByYou: readonly DataAccessExportSocialRelationshipRecord[];
  authoredPosts: readonly DataAccessExportSocialPostRecord[];
  authoredReactions: readonly DataAccessExportSocialReactionRecord[];
  authoredComments: readonly DataAccessExportSocialCommentRecord[];
  notifications: readonly DataAccessExportSocialNotificationRecord[];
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
