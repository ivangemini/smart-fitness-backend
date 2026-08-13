import {
  and,
  asc,
  desc,
  eq,
  exists,
  isNotNull,
  isNull,
  lt,
  or,
} from 'drizzle-orm';

import type { SocialMediaPublicDescriptor } from '../modules/social-media/contracts.js';
import { socialMediaAssets } from '../schema/social-media-assets.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';
import {
  socialStoryHighlightItems,
  socialStoryHighlights,
  type SocialStoryHighlightRow,
} from '../schema/social-story-expansion.js';
import {
  socialStories,
  type SocialStoryRow,
} from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import type { SocialStoryExpansionCursor } from './social-story-expansion-repository.js';

export type SocialStoryArchiveListRow = {
  story: SocialStoryRow;
  author: SocialProfileRow;
  image: SocialMediaPublicDescriptor | null;
};

export type SocialStoryHighlightItemListRow = SocialStoryArchiveListRow & {
  position: number;
};

export class SocialStoryArchiveRepository extends BaseRepository {
  async listArchiveOwned(
    userId: string,
    limit: number,
    cursor?: SocialStoryExpansionCursor,
  ): Promise<SocialStoryArchiveListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialStories.userId, userId),
        isNull(socialStories.deletedAt),
        isNotNull(socialStories.archivedAt),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialStories.archivedAt, cursor.createdAt),
            and(
              eq(socialStories.archivedAt, cursor.createdAt),
              lt(socialStories.id, cursor.id),
            ),
          )!,
        );
      }
      return this.db
        .select({
          story: socialStories,
          author: socialProfiles,
          image: socialMediaAssets.publicDescriptor,
        })
        .from(socialStories)
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialStories.userId),
        )
        .innerJoin(
          socialMediaAssets,
          and(
            eq(socialMediaAssets.id, socialStories.mediaAssetId),
            eq(socialMediaAssets.assetType, 'story_image'),
            eq(socialMediaAssets.state, 'approved'),
            isNotNull(socialMediaAssets.publicDescriptor),
          ),
        )
        .where(and(...conditions))
        .orderBy(desc(socialStories.archivedAt), desc(socialStories.id))
        .limit(limit);
    }, 'Failed to list story archive');
  }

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

  async createHighlight(
    userId: string,
    title: string,
    now: Date,
  ): Promise<SocialStoryHighlightRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialStoryHighlights)
        .values({ userId, title, createdAt: now, updatedAt: now })
        .returning();
      if (!row) throw new Error('Story highlight insert returned no row');
      return row;
    }, 'Failed to create story highlight');
  }

  async listHighlightsOwned(
    userId: string,
  ): Promise<SocialStoryHighlightRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialStoryHighlights)
          .where(eq(socialStoryHighlights.userId, userId))
          .orderBy(
            desc(socialStoryHighlights.updatedAt),
            desc(socialStoryHighlights.id),
          )
          .limit(50),
      'Failed to list story highlights',
    );
  }

  async listHighlightItemsOwned(
    userId: string,
    highlightId: string,
  ): Promise<SocialStoryHighlightItemListRow[] | null> {
    return this.execute(async () => {
      const [owned] = await this.db
        .select({ id: socialStoryHighlights.id })
        .from(socialStoryHighlights)
        .where(
          and(
            eq(socialStoryHighlights.id, highlightId),
            eq(socialStoryHighlights.userId, userId),
          ),
        )
        .limit(1);
      if (!owned) return null;
      return this.db
        .select({
          story: socialStories,
          author: socialProfiles,
          image: socialMediaAssets.publicDescriptor,
          position: socialStoryHighlightItems.position,
        })
        .from(socialStoryHighlightItems)
        .innerJoin(
          socialStories,
          eq(socialStories.id, socialStoryHighlightItems.storyId),
        )
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialStories.userId),
        )
        .innerJoin(
          socialMediaAssets,
          and(
            eq(socialMediaAssets.id, socialStories.mediaAssetId),
            eq(socialMediaAssets.assetType, 'story_image'),
            eq(socialMediaAssets.state, 'approved'),
            isNotNull(socialMediaAssets.publicDescriptor),
          ),
        )
        .where(
          and(
            eq(socialStoryHighlightItems.highlightId, highlightId),
            isNull(socialStories.deletedAt),
            isNotNull(socialStories.archivedAt),
          ),
        )
        .orderBy(
          asc(socialStoryHighlightItems.position),
          asc(socialStoryHighlightItems.storyId),
        )
        .limit(100);
    }, 'Failed to list story highlight items');
  }

  async deleteHighlightOwned(
    userId: string,
    highlightId: string,
  ): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .delete(socialStoryHighlights)
        .where(
          and(
            eq(socialStoryHighlights.id, highlightId),
            eq(socialStoryHighlights.userId, userId),
          ),
        )
        .returning({ id: socialStoryHighlights.id });
      return rows.length > 0;
    }, 'Failed to delete story highlight');
  }

  async addArchivedStoryToHighlight(
    userId: string,
    highlightId: string,
    storyId: string,
    position: number,
    now: Date,
  ): Promise<boolean> {
    return this.execute(async () => {
      const [highlight] = await this.db
        .select({ id: socialStoryHighlights.id })
        .from(socialStoryHighlights)
        .where(
          and(
            eq(socialStoryHighlights.id, highlightId),
            eq(socialStoryHighlights.userId, userId),
          ),
        )
        .limit(1);
      const [story] = await this.db
        .select({ id: socialStories.id })
        .from(socialStories)
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, userId),
            isNull(socialStories.deletedAt),
            isNotNull(socialStories.archivedAt),
          ),
        )
        .limit(1);
      if (!highlight || !story) return false;
      const rows = await this.db
        .insert(socialStoryHighlightItems)
        .values({ highlightId, storyId, position, addedAt: now })
        .onConflictDoNothing()
        .returning({ storyId: socialStoryHighlightItems.storyId });
      if (rows.length > 0) {
        await this.db
          .update(socialStoryHighlights)
          .set({ updatedAt: now })
          .where(eq(socialStoryHighlights.id, highlightId));
      }
      return rows.length > 0;
    }, 'Failed to add archived story to highlight');
  }

  async removeStoryFromHighlight(
    userId: string,
    highlightId: string,
    storyId: string,
    now: Date,
  ): Promise<boolean> {
    return this.execute(async () => {
      const ownedHighlight = this.db
        .select({ id: socialStoryHighlights.id })
        .from(socialStoryHighlights)
        .where(
          and(
            eq(socialStoryHighlights.id, highlightId),
            eq(socialStoryHighlights.userId, userId),
          ),
        );
      const rows = await this.db
        .delete(socialStoryHighlightItems)
        .where(
          and(
            eq(socialStoryHighlightItems.highlightId, highlightId),
            eq(socialStoryHighlightItems.storyId, storyId),
            exists(ownedHighlight),
          ),
        )
        .returning({ storyId: socialStoryHighlightItems.storyId });
      if (rows.length > 0) {
        await this.db
          .update(socialStoryHighlights)
          .set({ updatedAt: now })
          .where(eq(socialStoryHighlights.id, highlightId));
      }
      return rows.length > 0;
    }, 'Failed to remove story from highlight');
  }

  async clearHighlightItemsForStory(storyId: string): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryHighlightItems)
        .where(eq(socialStoryHighlightItems.storyId, storyId));
    }, 'Failed to clear story highlight items');
  }
}
