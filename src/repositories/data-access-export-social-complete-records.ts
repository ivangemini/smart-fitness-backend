import type { ParsedSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';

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

export type DataAccessExportSocialFollowRecord = {
  createdAt: Date;
};

export type DataAccessExportSocialFollowRequestRecord = {
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportSocialBlockRecord = {
  createdAt: Date;
};

export type DataAccessExportSocialReactionRecord = {
  createdAt: Date;
};

export type DataAccessExportSocialCommentRecord = {
  body: string;
  createdAt: Date;
};

export type DataAccessExportSocialCompleteRecords = {
  profile: DataAccessExportSocialProfileRecord;
  authoredPosts: readonly DataAccessExportSocialPostRecord[];
  outgoingFollows: readonly DataAccessExportSocialFollowRecord[];
  outgoingFollowRequests: readonly DataAccessExportSocialFollowRequestRecord[];
  outgoingBlocks: readonly DataAccessExportSocialBlockRecord[];
  authoredReactions: readonly DataAccessExportSocialReactionRecord[];
  authoredComments: readonly DataAccessExportSocialCommentRecord[];
};
