import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
  type SocialWorkoutReactionState,
} from '../../repositories/index.js';
import {
  createWorkoutReactionNotification,
  removeWorkoutReactionNotification,
} from '../social-notification/index.js';
import { createSocialWorkoutPostService } from '../social-workout-post/index.js';

export type SocialWorkoutReactionDto = {
  schemaVersion: 1;
  reacted: boolean;
  reactionCount: number;
};

export type SocialWorkoutReactionServiceErrorCode = 'SOCIAL_PROFILE_REQUIRED';

export class SocialWorkoutReactionServiceError extends Error {
  constructor(readonly code: SocialWorkoutReactionServiceErrorCode) {
    super(code);
    this.name = 'SocialWorkoutReactionServiceError';
  }
}

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<void> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialWorkoutReactionServiceError('SOCIAL_PROFILE_REQUIRED');
  }
};

const toDto = (state: SocialWorkoutReactionState): SocialWorkoutReactionDto => ({
  schemaVersion: 1,
  reacted: state.reacted,
  reactionCount: state.reactionCount,
});

export type SocialWorkoutReactionService = {
  get(
    userId: string,
    postId: string,
  ): Promise<SocialWorkoutReactionDto>;
  react(
    userId: string,
    postId: string,
  ): Promise<SocialWorkoutReactionDto>;
  unreact(
    userId: string,
    postId: string,
  ): Promise<SocialWorkoutReactionDto>;
};

export const createSocialWorkoutReactionService = (
  db: Database,
): SocialWorkoutReactionService => {
  const repositories = createRepositoryLayer(db);
  const workoutPosts = createSocialWorkoutPostService(db);

  const loadReadablePost = async (userId: string, postId: string) => {
    await workoutPosts.get(userId, postId);
    const post = await repositories.socialWorkoutPosts.getById(postId);
    if (!post) throw new Error('Readable social workout post disappeared');
    return post;
  };

  return {
    async get(userId, postId) {
      await loadReadablePost(userId, postId);
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },

    async react(userId, postId) {
      await requireProfile(repositories, userId);
      const post = await loadReadablePost(userId, postId);
      await repositories.socialWorkoutReactions.add(postId, userId);
      await createWorkoutReactionNotification(
        repositories,
        userId,
        postId,
        post.userId,
      );
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },

    async unreact(userId, postId) {
      await requireProfile(repositories, userId);
      const post = await loadReadablePost(userId, postId);
      await repositories.socialWorkoutReactions.remove(postId, userId);
      await removeWorkoutReactionNotification(
        repositories,
        userId,
        postId,
        post.userId,
      );
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },
  };
};
