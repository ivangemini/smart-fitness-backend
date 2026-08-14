import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  cancelStoryInteractionPush,
  createStoryLikeNotification,
  enqueueStoryInteractionPush,
  removeStoryLikeNotification,
} from '../social-notification/index.js';

export const SOCIAL_STORY_LIKE_SCHEMA_VERSION = 1 as const;

export type SocialStoryLikeStateDto = {
  schemaVersion: typeof SOCIAL_STORY_LIKE_SCHEMA_VERSION;
  storyId: string;
  liked: boolean;
};

export type SocialStoryLikeSummaryDto = {
  schemaVersion: typeof SOCIAL_STORY_LIKE_SCHEMA_VERSION;
  storyId: string;
  likeCount: number;
};

export type SocialStoryLikeServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_STORY_NOT_FOUND'
  | 'SOCIAL_STORY_SELF_LIKE_NOT_ALLOWED';

export class SocialStoryLikeServiceError extends Error {
  constructor(readonly code: SocialStoryLikeServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryLikeServiceError';
  }
}

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<void> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialStoryLikeServiceError('SOCIAL_PROFILE_REQUIRED');
  }
};

export const createSocialStoryLikeService = (
  db: Database,
  options: {
    now?: () => Date;
    deliveryProviderAvailable?: boolean;
  } = {},
) => {
  const repositories = createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());

  const loadReadableStory = async (
    repositoryLayer: RepositoryLayer,
    viewerUserId: string,
    storyId: string,
  ) => {
    const row = await repositoryLayer.socialStories.getActiveForViewer(
      viewerUserId,
      storyId,
      now(),
    );
    if (!row) {
      throw new SocialStoryLikeServiceError('SOCIAL_STORY_NOT_FOUND');
    }
    return row;
  };

  const assertNotSelf = (viewerUserId: string, ownerUserId: string): void => {
    if (viewerUserId === ownerUserId) {
      throw new SocialStoryLikeServiceError(
        'SOCIAL_STORY_SELF_LIKE_NOT_ALLOWED',
      );
    }
  };

  return {
    async getState(
      viewerUserId: string,
      storyId: string,
    ): Promise<SocialStoryLikeStateDto> {
      await loadReadableStory(repositories, viewerUserId, storyId);
      return {
        schemaVersion: SOCIAL_STORY_LIKE_SCHEMA_VERSION,
        storyId,
        liked: await repositories.socialStoryLikes.isLiked(
          storyId,
          viewerUserId,
        ),
      };
    },

    async like(
      viewerUserId: string,
      storyId: string,
    ): Promise<SocialStoryLikeStateDto> {
      return repositories.runInTransaction(async (transaction) => {
        await requireProfile(transaction, viewerUserId);
        const row = await loadReadableStory(transaction, viewerUserId, storyId);
        assertNotSelf(viewerUserId, row.story.userId);
        await transaction.socialStoryLikes.add(storyId, viewerUserId);
        const notification = await createStoryLikeNotification(
          transaction,
          viewerUserId,
          storyId,
          row.story.userId,
        );
        if (notification) {
          await enqueueStoryInteractionPush(
            transaction,
            notification,
            storyId,
            {
              deliveryProviderAvailable: options.deliveryProviderAvailable,
              now,
            },
          );
        }
        return {
          schemaVersion: SOCIAL_STORY_LIKE_SCHEMA_VERSION,
          storyId,
          liked: true,
        };
      });
    },

    async unlike(
      viewerUserId: string,
      storyId: string,
    ): Promise<SocialStoryLikeStateDto> {
      return repositories.runInTransaction(async (transaction) => {
        await requireProfile(transaction, viewerUserId);
        const row = await loadReadableStory(transaction, viewerUserId, storyId);
        assertNotSelf(viewerUserId, row.story.userId);
        await transaction.socialStoryLikes.remove(storyId, viewerUserId);
        const notification = await removeStoryLikeNotification(
          transaction,
          viewerUserId,
          storyId,
          row.story.userId,
        );
        await cancelStoryInteractionPush(transaction, notification, now());
        return {
          schemaVersion: SOCIAL_STORY_LIKE_SCHEMA_VERSION,
          storyId,
          liked: false,
        };
      });
    },

    async getOwnerSummary(
      ownerUserId: string,
      storyId: string,
    ): Promise<SocialStoryLikeSummaryDto> {
      const row = await loadReadableStory(repositories, ownerUserId, storyId);
      if (row.story.userId !== ownerUserId) {
        throw new SocialStoryLikeServiceError('SOCIAL_STORY_NOT_FOUND');
      }
      return {
        schemaVersion: SOCIAL_STORY_LIKE_SCHEMA_VERSION,
        storyId,
        likeCount: await repositories.socialStoryLikes.countVisible(storyId),
      };
    },
  };
};
