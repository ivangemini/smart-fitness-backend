import { and, eq, inArray, or, sql } from 'drizzle-orm';

import {
  SOCIAL_STORY_REACTION_TYPES,
  socialStoryReactions,
  type SocialStoryReactionType,
} from '../schema/social-story-reactions.js';
import { socialStories } from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';

export type SocialStoryReactionCounts = Record<SocialStoryReactionType, number>;

const emptyCounts = (): SocialStoryReactionCounts => ({
  love: 0,
  fire: 0,
  strong: 0,
  clap: 0,
});

export class SocialStoryReactionRepository extends BaseRepository {
  async getReaction(
    storyId: string,
    userId: string,
  ): Promise<SocialStoryReactionType | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ reaction: socialStoryReactions.reaction })
        .from(socialStoryReactions)
        .where(
          and(
            eq(socialStoryReactions.storyId, storyId),
            eq(socialStoryReactions.userId, userId),
          ),
        )
        .limit(1);
      return row?.reaction ?? null;
    }, 'Failed to load Story reaction state');
  }

  async countVisibleByType(
    storyId: string,
  ): Promise<SocialStoryReactionCounts> {
    return this.execute(async () => {
      const rows = await this.db
        .select({
          reaction: socialStoryReactions.reaction,
          count: sql<number>`count(*)::int`,
        })
        .from(socialStoryReactions)
        .where(
          and(
            eq(socialStoryReactions.storyId, storyId),
            profileIsNotModerationRestricted(
              this.db,
              socialStoryReactions.userId,
            ),
          ),
        )
        .groupBy(socialStoryReactions.reaction);
      const counts = emptyCounts();
      for (const row of rows) {
        if (SOCIAL_STORY_REACTION_TYPES.includes(row.reaction)) {
          counts[row.reaction] = Number(row.count ?? 0);
        }
      }
      return counts;
    }, 'Failed to count visible Story reactions');
  }

  async set(
    storyId: string,
    userId: string,
    reaction: SocialStoryReactionType,
  ): Promise<void> {
    await this.execute(async () => {
      const updatedAt = new Date();
      await this.db
        .insert(socialStoryReactions)
        .values({ storyId, userId, reaction, updatedAt })
        .onConflictDoUpdate({
          target: [socialStoryReactions.storyId, socialStoryReactions.userId],
          set: { reaction, updatedAt },
        });
    }, 'Failed to set Story reaction');
  }

  async clear(storyId: string, userId: string): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryReactions)
        .where(
          and(
            eq(socialStoryReactions.storyId, storyId),
            eq(socialStoryReactions.userId, userId),
          ),
        );
    }, 'Failed to clear Story reaction');
  }

  async clearForStory(storyId: string): Promise<void> {
    await this.execute(
      () =>
        this.db
          .delete(socialStoryReactions)
          .where(eq(socialStoryReactions.storyId, storyId)),
      'Failed to clear reactions for Story',
    );
  }

  async clearBetweenUsers(
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    await this.execute(async () => {
      const firstUserStories = this.db
        .select({ id: socialStories.id })
        .from(socialStories)
        .where(eq(socialStories.userId, firstUserId));
      const secondUserStories = this.db
        .select({ id: socialStories.id })
        .from(socialStories)
        .where(eq(socialStories.userId, secondUserId));

      await this.db
        .delete(socialStoryReactions)
        .where(
          or(
            and(
              eq(socialStoryReactions.userId, firstUserId),
              inArray(socialStoryReactions.storyId, secondUserStories),
            ),
            and(
              eq(socialStoryReactions.userId, secondUserId),
              inArray(socialStoryReactions.storyId, firstUserStories),
            ),
          ),
        );
    }, 'Failed to clear Story reactions between users');
  }
}
