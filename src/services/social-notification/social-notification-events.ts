import type { RepositoryLayer } from '../../repositories/index.js';
import type { SocialNotificationRow } from '../../schema/social-notifications.js';

const followRequestKey = (actorUserId: string): string =>
  `follow_request:${actorUserId}`;
const followAcceptedKey = (actorUserId: string): string =>
  `follow_accepted:${actorUserId}`;
const workoutReactionKey = (postId: string, actorUserId: string): string =>
  `workout_reaction:${postId}:${actorUserId}`;
const workoutCommentKey = (commentId: string): string =>
  `workout_comment:${commentId}`;
const storyLikeKey = (storyId: string, actorUserId: string): string =>
  `story_like:${storyId}:${actorUserId}`;
const storyReactionKey = (storyId: string, actorUserId: string): string =>
  `story_reaction:${storyId}:${actorUserId}`;

const createForOtherUser = async (
  repositories: RepositoryLayer,
  input: {
    userId: string;
    actorUserId: string;
    type:
      | 'follow_request'
      | 'follow_accepted'
      | 'workout_reaction'
      | 'workout_comment'
      | 'story_like'
      | 'story_reaction';
    dedupeKey: string;
    postId?: string;
    commentId?: string;
    storyId?: string;
  },
): Promise<SocialNotificationRow | null> => {
  if (input.userId === input.actorUserId) return null;
  return repositories.socialNotifications.create(input);
};

export const createFollowRequestNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> => {
  await createForOtherUser(repositories, {
    userId: targetUserId,
    actorUserId,
    type: 'follow_request',
    dedupeKey: followRequestKey(actorUserId),
  });
};

export const removeFollowRequestNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> => {
  await repositories.socialNotifications.deleteByDedupeKey(
    targetUserId,
    followRequestKey(actorUserId),
  );
};

export const createFollowAcceptedNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> => {
  await createForOtherUser(repositories, {
    userId: targetUserId,
    actorUserId,
    type: 'follow_accepted',
    dedupeKey: followAcceptedKey(actorUserId),
  });
};

export const removeFollowAcceptedNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> => {
  await repositories.socialNotifications.deleteByDedupeKey(
    targetUserId,
    followAcceptedKey(actorUserId),
  );
};

export const createWorkoutReactionNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
): Promise<void> => {
  await createForOtherUser(repositories, {
    userId: postOwnerUserId,
    actorUserId,
    type: 'workout_reaction',
    postId,
    dedupeKey: workoutReactionKey(postId, actorUserId),
  });
};

export const removeWorkoutReactionNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
): Promise<void> => {
  await repositories.socialNotifications.deleteByDedupeKey(
    postOwnerUserId,
    workoutReactionKey(postId, actorUserId),
  );
};

export const createWorkoutCommentNotification = async (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
  commentId: string,
): Promise<void> => {
  await createForOtherUser(repositories, {
    userId: postOwnerUserId,
    actorUserId,
    type: 'workout_comment',
    postId,
    commentId,
    dedupeKey: workoutCommentKey(commentId),
  });
};

export const createStoryLikeNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  storyId: string,
  storyOwnerUserId: string,
): Promise<SocialNotificationRow | null> =>
  createForOtherUser(repositories, {
    userId: storyOwnerUserId,
    actorUserId,
    type: 'story_like',
    storyId,
    dedupeKey: storyLikeKey(storyId, actorUserId),
  });

export const removeStoryLikeNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  storyId: string,
  storyOwnerUserId: string,
): Promise<SocialNotificationRow | null> =>
  repositories.socialNotifications.deleteByDedupeKey(
    storyOwnerUserId,
    storyLikeKey(storyId, actorUserId),
  );

export const createStoryReactionNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  storyId: string,
  storyOwnerUserId: string,
): Promise<SocialNotificationRow | null> =>
  createForOtherUser(repositories, {
    userId: storyOwnerUserId,
    actorUserId,
    type: 'story_reaction',
    storyId,
    dedupeKey: storyReactionKey(storyId, actorUserId),
  });

export const removeStoryReactionNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  storyId: string,
  storyOwnerUserId: string,
): Promise<SocialNotificationRow | null> =>
  repositories.socialNotifications.deleteByDedupeKey(
    storyOwnerUserId,
    storyReactionKey(storyId, actorUserId),
  );
