import type {
  DataAccessExportSocialCounterpartyRecord,
  DataAccessExportSocialRecords,
} from '../repositories/data-access-export-social-records.js';

export const DATA_ACCESS_EXPORT_SOCIAL_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID =
  'social_relationships_and_account_activity' as const;

type SocialCounterparty = {
  username: string;
  displayName: string;
} | null;

export type DataAccessExportSocialProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_SOCIAL_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID;
  profile: {
    username: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    visibility: 'public' | 'private';
    createdAt: string;
    updatedAt: string;
  } | null;
  following: readonly {
    counterparty: SocialCounterparty;
    createdAt: string;
  }[];
  followers: readonly {
    counterparty: SocialCounterparty;
    createdAt: string;
  }[];
  sentFollowRequests: readonly {
    counterparty: SocialCounterparty;
    createdAt: string;
    updatedAt: string;
  }[];
  receivedFollowRequests: readonly {
    counterparty: SocialCounterparty;
    createdAt: string;
    updatedAt: string;
  }[];
  blocksByYou: readonly {
    counterparty: SocialCounterparty;
    createdAt: string;
  }[];
  authoredPosts: readonly {
    title: string | null;
    durationMinutes: number | null;
    exercises: readonly {
      name: string;
      sets: readonly {
        weight: number | null;
        reps: number | null;
        rpe: number | null;
      }[];
    }[];
    totalVolume: number | null;
    caption: string | null;
    receivedReactionCount: number;
    receivedCommentCount: number;
    createdAt: string;
  }[];
  authoredReactions: readonly {
    targetPostAuthor: SocialCounterparty;
    targetPostCreatedAt: string;
    createdAt: string;
  }[];
  authoredComments: readonly {
    targetPostAuthor: SocialCounterparty;
    targetPostCreatedAt: string;
    body: string;
    createdAt: string;
  }[];
  notifications: readonly {
    actor: SocialCounterparty;
    type:
      | 'follow_request'
      | 'follow_accepted'
      | 'workout_reaction'
      | 'workout_comment';
    targetPostCreatedAt: string | null;
    readAt: string | null;
    createdAt: string;
  }[];
};

const projectCounterparty = (
  value: DataAccessExportSocialCounterpartyRecord,
): SocialCounterparty =>
  value
    ? {
        username: value.username,
        displayName: value.displayName,
      }
    : null;

export const projectDataAccessExportSocial = (
  records: DataAccessExportSocialRecords,
): DataAccessExportSocialProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_SOCIAL_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
  profile: records.profile
    ? {
        username: records.profile.username,
        displayName: records.profile.displayName,
        avatarUrl: records.profile.avatarUrl,
        bio: records.profile.bio,
        visibility: records.profile.visibility,
        createdAt: records.profile.createdAt.toISOString(),
        updatedAt: records.profile.updatedAt.toISOString(),
      }
    : null,
  following: records.following.map((relationship) => ({
    counterparty: projectCounterparty(relationship.counterparty),
    createdAt: relationship.createdAt.toISOString(),
  })),
  followers: records.followers.map((relationship) => ({
    counterparty: projectCounterparty(relationship.counterparty),
    createdAt: relationship.createdAt.toISOString(),
  })),
  sentFollowRequests: records.sentFollowRequests.map((request) => ({
    counterparty: projectCounterparty(request.counterparty),
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  })),
  receivedFollowRequests: records.receivedFollowRequests.map((request) => ({
    counterparty: projectCounterparty(request.counterparty),
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  })),
  blocksByYou: records.blocksByYou.map((block) => ({
    counterparty: projectCounterparty(block.counterparty),
    createdAt: block.createdAt.toISOString(),
  })),
  authoredPosts: records.authoredPosts.map((post) => ({
    title: post.snapshot.title,
    durationMinutes: post.snapshot.durationMinutes,
    exercises: post.snapshot.exercises,
    totalVolume: post.snapshot.totalVolume,
    caption: post.caption,
    receivedReactionCount: post.receivedReactionCount,
    receivedCommentCount: post.receivedCommentCount,
    createdAt: post.createdAt.toISOString(),
  })),
  authoredReactions: records.authoredReactions.map((reaction) => ({
    targetPostAuthor: projectCounterparty(reaction.targetPostAuthor),
    targetPostCreatedAt: reaction.targetPostCreatedAt.toISOString(),
    createdAt: reaction.createdAt.toISOString(),
  })),
  authoredComments: records.authoredComments.map((comment) => ({
    targetPostAuthor: projectCounterparty(comment.targetPostAuthor),
    targetPostCreatedAt: comment.targetPostCreatedAt.toISOString(),
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  })),
  notifications: records.notifications.map((notification) => ({
    actor: projectCounterparty(notification.actor),
    type: notification.type,
    targetPostCreatedAt:
      notification.targetPostCreatedAt?.toISOString() ?? null,
    readAt: notification.readAt?.toISOString() ?? null,
    createdAt: notification.createdAt.toISOString(),
  })),
});
