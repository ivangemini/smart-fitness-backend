import type { SocialStoryReactionType } from '../schema/social-story-reactions.js';
import type { ParsedSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';

export const DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES = 1_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REACTIONS = 5_000 as const;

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

export type DataAccessExportSocialStoryRecord = {
  caption: string | null;
  overlay: {
    text: string;
    placement: 'top' | 'center' | 'bottom';
  } | null;
  createdAt: Date;
  expiresAt: Date;
};

export type DataAccessExportSocialStoryViewRecord = {
  viewedAt: Date;
};

export type DataAccessExportSocialStoryLikeRecord = {
  createdAt: Date;
};

export type DataAccessExportSocialStoryReactionRecord = {
  reaction: SocialStoryReactionType;
  createdAt: Date;
  updatedAt: Date;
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
  authoredStories: readonly DataAccessExportSocialStoryRecord[];
  storyViews: readonly DataAccessExportSocialStoryViewRecord[];
  authoredStoryLikes: readonly DataAccessExportSocialStoryLikeRecord[];
  authoredStoryReactions: readonly DataAccessExportSocialStoryReactionRecord[];
  outgoingFollows: readonly DataAccessExportSocialFollowRecord[];
  outgoingFollowRequests: readonly DataAccessExportSocialFollowRequestRecord[];
  outgoingBlocks: readonly DataAccessExportSocialBlockRecord[];
  authoredReactions: readonly DataAccessExportSocialReactionRecord[];
  authoredComments: readonly DataAccessExportSocialCommentRecord[];
};
