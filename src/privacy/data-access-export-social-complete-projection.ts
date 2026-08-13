import type { DataAccessExportSocialCompleteRecords } from '../repositories/data-access-export-social-complete-records.js';

export const DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID =
  'social_relationships_and_account_activity' as const;
export const DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION = 2 as const;

export type DataAccessExportSocialCompleteProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID;
  profile: {
    username: string;
    displayName: string;
    bio: string | null;
    visibility: 'public' | 'private';
    createdAt: string;
    updatedAt: string;
  } | null;
  authoredPosts: readonly {
    workout: DataAccessExportSocialCompleteRecords['authoredPosts'][number]['snapshot'];
    caption: string | null;
    createdAt: string;
  }[];
  authoredStories: readonly {
    caption: string | null;
    overlay: {
      text: string;
      placement: 'top' | 'center' | 'bottom';
    } | null;
    audience: DataAccessExportSocialCompleteRecords['authoredStories'][number]['audience'];
    createdAt: string;
    expiresAt: string;
    archivedAt: string | null;
  }[];
  storyViews: readonly {
    viewedAt: string;
  }[];
  authoredStoryLikes: readonly {
    createdAt: string;
  }[];
  authoredStoryReactions: readonly {
    reaction: DataAccessExportSocialCompleteRecords['authoredStoryReactions'][number]['reaction'];
    createdAt: string;
    updatedAt: string;
  }[];
  storyCloseFriends: readonly {
    createdAt: string;
  }[];
  authoredStoryReplies: readonly {
    body: string;
    createdAt: string;
  }[];
  storyHighlights: readonly {
    title: string;
    createdAt: string;
    updatedAt: string;
  }[];
  storyHighlightItems: readonly {
    position: number;
    addedAt: string;
  }[];
  storyPushPreference: {
    interactionPushEnabled: boolean;
    effectiveEnabled: false;
    updatedAt: string;
  } | null;
  outgoingFollows: readonly {
    direction: 'outgoing';
    createdAt: string;
  }[];
  outgoingFollowRequests: readonly {
    direction: 'outgoing';
    createdAt: string;
    updatedAt: string;
  }[];
  outgoingBlocks: readonly {
    createdAt: string;
  }[];
  authoredReactions: readonly {
    createdAt: string;
  }[];
  authoredComments: readonly {
    body: string;
    createdAt: string;
  }[];
};

export const projectDataAccessExportSocial = (
  records: DataAccessExportSocialCompleteRecords,
): DataAccessExportSocialCompleteProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
  profile: records.profile
    ? {
        username: records.profile.username,
        displayName: records.profile.displayName,
        bio: records.profile.bio,
        visibility: records.profile.visibility,
        createdAt: records.profile.createdAt.toISOString(),
        updatedAt: records.profile.updatedAt.toISOString(),
      }
    : null,
  authoredPosts: records.authoredPosts.map((post) => ({
    workout: post.snapshot,
    caption: post.caption,
    createdAt: post.createdAt.toISOString(),
  })),
  authoredStories: records.authoredStories.map((story) => ({
    caption: story.caption,
    overlay: story.overlay,
    audience: story.audience,
    createdAt: story.createdAt.toISOString(),
    expiresAt: story.expiresAt.toISOString(),
    archivedAt: story.archivedAt?.toISOString() ?? null,
  })),
  storyViews: records.storyViews.map((view) => ({
    viewedAt: view.viewedAt.toISOString(),
  })),
  authoredStoryLikes: records.authoredStoryLikes.map((like) => ({
    createdAt: like.createdAt.toISOString(),
  })),
  authoredStoryReactions: records.authoredStoryReactions.map((reaction) => ({
    reaction: reaction.reaction,
    createdAt: reaction.createdAt.toISOString(),
    updatedAt: reaction.updatedAt.toISOString(),
  })),
  storyCloseFriends: records.storyCloseFriends.map((closeFriend) => ({
    createdAt: closeFriend.createdAt.toISOString(),
  })),
  authoredStoryReplies: records.authoredStoryReplies.map((reply) => ({
    body: reply.body,
    createdAt: reply.createdAt.toISOString(),
  })),
  storyHighlights: records.storyHighlights.map((highlight) => ({
    title: highlight.title,
    createdAt: highlight.createdAt.toISOString(),
    updatedAt: highlight.updatedAt.toISOString(),
  })),
  storyHighlightItems: records.storyHighlightItems.map((item) => ({
    position: item.position,
    addedAt: item.addedAt.toISOString(),
  })),
  storyPushPreference: records.storyPushPreference
    ? {
        interactionPushEnabled:
          records.storyPushPreference.interactionPushEnabled,
        effectiveEnabled: false,
        updatedAt: records.storyPushPreference.updatedAt.toISOString(),
      }
    : null,
  outgoingFollows: records.outgoingFollows.map((follow) => ({
    direction: 'outgoing',
    createdAt: follow.createdAt.toISOString(),
  })),
  outgoingFollowRequests: records.outgoingFollowRequests.map((request) => ({
    direction: 'outgoing',
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  })),
  outgoingBlocks: records.outgoingBlocks.map((block) => ({
    createdAt: block.createdAt.toISOString(),
  })),
  authoredReactions: records.authoredReactions.map((reaction) => ({
    createdAt: reaction.createdAt.toISOString(),
  })),
  authoredComments: records.authoredComments.map((comment) => ({
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  })),
});
