import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
  type SocialWorkoutReactionState,
} from '../../repositories/index.js';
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

  const assertReadable = async (userId: string, postId: string) => {
    await workoutPosts.get(userId, postId);
  };

  return {
    async get(userId, postId) {
      await assertReadable(userId, postId);
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },

    async react(userId, postId) {
      await requireProfile(repositories, userId);
      await assertReadable(userId, postId);
      await repositories.socialWorkoutReactions.add(postId, userId);
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },

    async unreact(userId, postId) {
      await requireProfile(repositories, userId);
      await assertReadable(userId, postId);
      await repositories.socialWorkoutReactions.remove(postId, userId);
      return toDto(
        await repositories.socialWorkoutReactions.getState(postId, userId),
      );
    },
  };
};
