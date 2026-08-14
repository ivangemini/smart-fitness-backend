import { and, eq, isNull } from 'drizzle-orm';

import {
  socialStoryHighlightItems,
  socialStoryPushPreferences,
} from '../schema/social-story-expansion.js';
import { socialStories } from '../schema/social-stories.js';
import { SocialStoryExpansionRepository } from './social-story-expansion-repository.js';

export class SocialStoryExpansionFacadeRepository extends SocialStoryExpansionRepository {
  async archiveExpiredOwned(
    storyId: string,
    userId: string,
    archivedAt: Date,
  ): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialStories)
        .set({ archivedAt })
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, userId),
            isNull(socialStories.deletedAt),
            isNull(socialStories.archivedAt),
          ),
        )
        .returning({ id: socialStories.id });
      return rows.length > 0;
    }, 'Failed to archive expired story');
  }

  async clearHighlightItemsForStory(storyId: string): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryHighlightItems)
        .where(eq(socialStoryHighlightItems.storyId, storyId));
    }, 'Failed to clear story highlight items');
  }

  async getPushPreferenceForDelivery(userId: string) {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialStoryPushPreferences)
        .where(eq(socialStoryPushPreferences.userId, userId))
        .for('update')
        .limit(1);
      return row ?? null;
    }, 'Failed to lock story push preference for delivery');
  }
}
