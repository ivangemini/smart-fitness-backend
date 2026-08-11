import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { socialStoryLikes } from '../schema/social-story-likes.js';
import { socialStories } from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';

export class SocialStoryLikeRepository extends BaseRepository {
  async isLiked(storyId: string, userId: string): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: socialStoryLikes.id })
        .from(socialStoryLikes)
        .where(
          and(
            eq(socialStoryLikes.storyId, storyId),
            eq(socialStoryLikes.userId, userId),
          ),
        )
        .limit(1);
      return Boolean(row);
    }, 'Failed to load Story Like state');
  }

  async countVisible(storyId: string): Promise<number> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(socialStoryLikes)
        .where(
          and(
            eq(socialStoryLikes.storyId, storyId),
            profileIsNotModerationRestricted(this.db, socialStoryLikes.userId),
          ),
        );
      return Number(row?.count ?? 0);
    }, 'Failed to count visible Story Likes');
  }

  async add(storyId: string, userId: string): Promise<void> {
    await this.execute(async () => {
      await this.db
        .insert(socialStoryLikes)
        .values({ storyId, userId })
        .onConflictDoNothing({
          target: [socialStoryLikes.storyId, socialStoryLikes.userId],
        });
    }, 'Failed to add Story Like');
  }

  async remove(storyId: string, userId: string): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryLikes)
        .where(
          and(
            eq(socialStoryLikes.storyId, storyId),
            eq(socialStoryLikes.userId, userId),
          ),
        );
    }, 'Failed to remove Story Like');
  }

  async clearForStory(storyId: string): Promise<void> {
    await this.execute(
      () =>
        this.db
          .delete(socialStoryLikes)
          .where(eq(socialStoryLikes.storyId, storyId)),
      'Failed to clear Story Likes for Story',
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
        .delete(socialStoryLikes)
        .where(
          or(
            and(
              eq(socialStoryLikes.userId, firstUserId),
              inArray(socialStoryLikes.storyId, secondUserStories),
            ),
            and(
              eq(socialStoryLikes.userId, secondUserId),
              inArray(socialStoryLikes.storyId, firstUserStories),
            ),
          ),
        );
    }, 'Failed to clear Story Likes between users');
  }
}
