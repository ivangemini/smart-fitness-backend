import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { SocialStoryReactionType } from '../../schema/social-story-reactions.js';
import {
  cancelStoryInteractionPush,
  createStoryReactionNotification,
  enqueueStoryInteractionPush,
  removeStoryReactionNotification,
} from '../social-notification/index.js';

export const SOCIAL_STORY_REACTION_SCHEMA_VERSION = 1 as const;

export type SocialStoryReactionStateDto = {
  schemaVersion: typeof SOCIAL_STORY_REACTION_SCHEMA_VERSION;
  storyId: string;
  reaction: SocialStoryReactionType | null;
};

export type SocialStoryReactionSummaryDto = {
  schemaVersion: typeof SOCIAL_STORY_REACTION_SCHEMA_VERSION;
  storyId: string;
  counts: Record<SocialStoryReactionType, number>;
  totalCount: number;
};

export type SocialStoryReactionServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_STORY_NOT_FOUND'
  | 'SOCIAL_STORY_SELF_REACTION_NOT_ALLOWED';

export class SocialStoryReactionServiceError extends Error {
  constructor(readonly code: SocialStoryReactionServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryReactionServiceError';
  }
}

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<void> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialStoryReactionServiceError('SOCIAL_PROFILE_REQUIRED');
  }
};

export const createSocialStoryReactionService = (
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
      throw new SocialStoryReactionServiceError('SOCIAL_STORY_NOT_FOUND');
    }
    return row;
  };

  const assertNotSelf = (viewerUserId: string, ownerUserId: string): void => {
    if (viewerUserId === ownerUserId) {
      throw new SocialStoryReactionServiceError(
        'SOCIAL_STORY_SELF_REACTION_NOT_ALLOWED',
      );
    }
  };

  return {
    async getState(
      viewerUserId: string,
      storyId: string,
    ): Promise<SocialStoryReactionStateDto> {
      await loadReadableStory(repositories, viewerUserId, storyId);
      return {
        schemaVersion: SOCIAL_STORY_REACTION_SCHEMA_VERSION,
        storyId,
        reaction: await repositories.socialStoryReactions.getReaction(
          storyId,
          viewerUserId,
        ),
      };
    },

    async set(
      viewerUserId: string,
      storyId: string,
      reaction: SocialStoryReactionType,
    ): Promise<SocialStoryReactionStateDto> {
      return repositories.runInTransaction(async (transaction) => {
        await requireProfile(transaction, viewerUserId);
        const row = await loadReadableStory(transaction, viewerUserId, storyId);
        assertNotSelf(viewerUserId, row.story.userId);
        await transaction.socialStoryReactions.set(
          storyId,
          viewerUserId,
          reaction,
        );
        const notification = await createStoryReactionNotification(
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
          schemaVersion: SOCIAL_STORY_REACTION_SCHEMA_VERSION,
          storyId,
          reaction,
        };
      });
    },

    async clear(
      viewerUserId: string,
      storyId: string,
    ): Promise<SocialStoryReactionStateDto> {
      return repositories.runInTransaction(async (transaction) => {
        await requireProfile(transaction, viewerUserId);
        const row = await loadReadableStory(transaction, viewerUserId, storyId);
        assertNotSelf(viewerUserId, row.story.userId);
        await transaction.socialStoryReactions.clear(storyId, viewerUserId);
        const notification = await removeStoryReactionNotification(
          transaction,
          viewerUserId,
          storyId,
          row.story.userId,
        );
        await cancelStoryInteractionPush(transaction, notification, now());
        return {
          schemaVersion: SOCIAL_STORY_REACTION_SCHEMA_VERSION,
          storyId,
          reaction: null,
        };
      });
    },

    async getOwnerSummary(
      ownerUserId: string,
      storyId: string,
    ): Promise<SocialStoryReactionSummaryDto> {
      const row = await loadReadableStory(repositories, ownerUserId, storyId);
      if (row.story.userId !== ownerUserId) {
        throw new SocialStoryReactionServiceError('SOCIAL_STORY_NOT_FOUND');
      }
      const counts =
        await repositories.socialStoryReactions.countVisibleByType(storyId);
      return {
        schemaVersion: SOCIAL_STORY_REACTION_SCHEMA_VERSION,
        storyId,
        counts,
        totalCount: Object.values(counts).reduce(
          (sum, value) => sum + value,
          0,
        ),
      };
    },
  };
};
