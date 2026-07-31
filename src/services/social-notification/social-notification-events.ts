import type { RepositoryLayer } from '../../repositories/index.js';

const followRequestKey = (actorUserId: string): string =>
  `follow_request:${actorUserId}`;
const followAcceptedKey = (actorUserId: string): string =>
  `follow_accepted:${actorUserId}`;
const workoutReactionKey = (postId: string, actorUserId: string): string =>
  `workout_reaction:${postId}:${actorUserId}`;
const workoutCommentKey = (commentId: string): string =>
  `workout_comment:${commentId}`;

const createForOtherUser = async (
  repositories: RepositoryLayer,
  input: {
    userId: string;
    actorUserId: string;
    type:
      | 'follow_request'
      | 'follow_accepted'
      | 'workout_reaction'
      | 'workout_comment';
    dedupeKey: string;
    postId?: string;
    commentId?: string;
  },
): Promise<void> => {
  if (input.userId === input.actorUserId) return;
  await repositories.socialNotifications.create(input);
};

export const createFollowRequestNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> =>
  createForOtherUser(repositories, {
    userId: targetUserId,
    actorUserId,
    type: 'follow_request',
    dedupeKey: followRequestKey(actorUserId),
  });

export const removeFollowRequestNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> =>
  repositories.socialNotifications.deleteByDedupeKey(
    targetUserId,
    followRequestKey(actorUserId),
  );

export const createFollowAcceptedNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> =>
  createForOtherUser(repositories, {
    userId: targetUserId,
    actorUserId,
    type: 'follow_accepted',
    dedupeKey: followAcceptedKey(actorUserId),
  });

export const removeFollowAcceptedNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  targetUserId: string,
): Promise<void> =>
  repositories.socialNotifications.deleteByDedupeKey(
    targetUserId,
    followAcceptedKey(actorUserId),
  );

export const createWorkoutReactionNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
): Promise<void> =>
  createForOtherUser(repositories, {
    userId: postOwnerUserId,
    actorUserId,
    type: 'workout_reaction',
    postId,
    dedupeKey: workoutReactionKey(postId, actorUserId),
  });

export const removeWorkoutReactionNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
): Promise<void> =>
  repositories.socialNotifications.deleteByDedupeKey(
    postOwnerUserId,
    workoutReactionKey(postId, actorUserId),
  );

export const createWorkoutCommentNotification = (
  repositories: RepositoryLayer,
  actorUserId: string,
  postId: string,
  postOwnerUserId: string,
  commentId: string,
): Promise<void> =>
  createForOtherUser(repositories, {
    userId: postOwnerUserId,
    actorUserId,
    type: 'workout_comment',
    postId,
    commentId,
    dedupeKey: workoutCommentKey(commentId),
  });
