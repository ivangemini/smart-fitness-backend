import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { socialWorkoutReactions } from '../schema/social-workout-reactions.js';

export type SocialWorkoutReactionState = {
  reacted: boolean;
  reactionCount: number;
};

export class SocialWorkoutReactionRepository extends BaseRepository {
  async getState(
    postId: string,
    userId: string,
  ): Promise<SocialWorkoutReactionState> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          reactionCount: sql<number>`count(*)::int`,
          reacted: sql<boolean>`(
            count(*) filter (
              where ${socialWorkoutReactions.userId} = ${userId}
            ) > 0
          )`,
        })
        .from(socialWorkoutReactions)
        .where(
          and(
            eq(socialWorkoutReactions.postId, postId),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutReactions.userId,
            ),
          ),
        );

      return {
        reacted: Boolean(row?.reacted),
        reactionCount: Number(row?.reactionCount ?? 0),
      };
    }, 'Failed to load visible social workout reaction state');
  }

  async add(postId: string, userId: string): Promise<void> {
    return this.execute(async () => {
      await this.db
        .insert(socialWorkoutReactions)
        .values({ postId, userId })
        .onConflictDoNothing({
          target: [
            socialWorkoutReactions.postId,
            socialWorkoutReactions.userId,
          ],
        });
    }, 'Failed to add social workout reaction');
  }

  async remove(postId: string, userId: string): Promise<void> {
    return this.execute(async () => {
      await this.db
        .delete(socialWorkoutReactions)
        .where(
          and(
            eq(socialWorkoutReactions.postId, postId),
            eq(socialWorkoutReactions.userId, userId),
          ),
        );
    }, 'Failed to remove social workout reaction');
  }

  async clearBetweenUsers(
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    return this.execute(async () => {
      const firstUserPosts = this.db
        .select({ id: socialWorkoutPosts.id })
        .from(socialWorkoutPosts)
        .where(eq(socialWorkoutPosts.userId, firstUserId));
      const secondUserPosts = this.db
        .select({ id: socialWorkoutPosts.id })
        .from(socialWorkoutPosts)
        .where(eq(socialWorkoutPosts.userId, secondUserId));

      await this.db
        .delete(socialWorkoutReactions)
        .where(
          or(
            and(
              eq(socialWorkoutReactions.userId, firstUserId),
              inArray(socialWorkoutReactions.postId, secondUserPosts),
            ),
            and(
              eq(socialWorkoutReactions.userId, secondUserId),
              inArray(socialWorkoutReactions.postId, firstUserPosts),
            ),
          ),
        );
    }, 'Failed to clear social workout reactions between users');
  }
}
