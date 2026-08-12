import { describe, expect, it, vi } from 'vitest';

import type { RepositoryLayer } from '../src/repositories/index.js';
import {
  createStoryLikeNotification,
  createStoryReactionNotification,
  removeStoryLikeNotification,
  removeStoryReactionNotification,
} from '../src/services/social-notification/index.js';

const STORY_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';

const createRepositories = () => {
  const create = vi.fn().mockResolvedValue(undefined);
  const deleteByDedupeKey = vi.fn().mockResolvedValue(undefined);
  return {
    repositories: {
      socialNotifications: { create, deleteByDedupeKey },
    } as unknown as RepositoryLayer,
    create,
    deleteByDedupeKey,
  };
};

describe('Story interaction notification events', () => {
  it(
    'creates bounded Story Like and Reaction targets with stable dedupe keys',
    async () => {
      const { repositories, create } = createRepositories();

      await createStoryLikeNotification(
        repositories,
        ACTOR_ID,
        STORY_ID,
        OWNER_ID,
      );
      await createStoryReactionNotification(
        repositories,
        ACTOR_ID,
        STORY_ID,
        OWNER_ID,
      );

      expect(create).toHaveBeenNthCalledWith(1, {
        userId: OWNER_ID,
        actorUserId: ACTOR_ID,
        type: 'story_like',
        storyId: STORY_ID,
        dedupeKey: `story_like:${STORY_ID}:${ACTOR_ID}`,
      });
      expect(create).toHaveBeenNthCalledWith(2, {
        userId: OWNER_ID,
        actorUserId: ACTOR_ID,
        type: 'story_reaction',
        storyId: STORY_ID,
        dedupeKey: `story_reaction:${STORY_ID}:${ACTOR_ID}`,
      });
    },
  );

  it('suppresses self notifications', async () => {
    const { repositories, create } = createRepositories();

    await createStoryLikeNotification(
      repositories,
      OWNER_ID,
      STORY_ID,
      OWNER_ID,
    );
    await createStoryReactionNotification(
      repositories,
      OWNER_ID,
      STORY_ID,
      OWNER_ID,
    );

    expect(create).not.toHaveBeenCalled();
  });

  it(
    'removes Like and Reaction notifications using the same dedupe identity',
    async () => {
      const { repositories, deleteByDedupeKey } = createRepositories();

      await removeStoryLikeNotification(
        repositories,
        ACTOR_ID,
        STORY_ID,
        OWNER_ID,
      );
      await removeStoryReactionNotification(
        repositories,
        ACTOR_ID,
        STORY_ID,
        OWNER_ID,
      );

      expect(deleteByDedupeKey).toHaveBeenNthCalledWith(
        1,
        OWNER_ID,
        `story_like:${STORY_ID}:${ACTOR_ID}`,
      );
      expect(deleteByDedupeKey).toHaveBeenNthCalledWith(
        2,
        OWNER_ID,
        `story_reaction:${STORY_ID}:${ACTOR_ID}`,
      );
    },
  );
});
