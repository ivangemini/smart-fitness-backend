import {
  and,
  asc,
  desc,
  eq,
  exists,
  isNotNull,
  isNull,
  lt,
  ne,
  notExists,
  or,
} from 'drizzle-orm';

import type { SocialMediaPublicDescriptor } from '../modules/social-media/contracts.js';
import { socialBlocks, socialFollows } from '../schema/social-graph.js';
import { socialMediaAssets } from '../schema/social-media-assets.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';
import {
  socialStoryCloseFriends,
  socialStoryHighlightItems,
  socialStoryHighlights,
  socialStoryPushPreferences,
  socialStoryReplies,
  type SocialStoryCloseFriendRow,
  type SocialStoryHighlightRow,
  type SocialStoryPushPreferenceRow,
  type SocialStoryReplyRow,
} from '../schema/social-story-expansion.js';
import {
  socialStories,
  socialStoryViews,
  type SocialStoryRow,
  type SocialStoryViewRow,
} from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';

export type SocialStoryExpansionCursor = { createdAt: Date; id: string };
export type SocialStoryCloseFriendListRow = {
  membership: SocialStoryCloseFriendRow;
  profile: SocialProfileRow;
};
export type SocialStoryViewerListRow = {
  view: SocialStoryViewRow;
  profile: SocialProfileRow;
};
export type SocialStoryReplyListRow = {
  reply: SocialStoryReplyRow;
  author: SocialProfileRow;
};
export type SocialStoryArchiveListRow = {
  story: SocialStoryRow;
  author: SocialProfileRow;
  image: SocialMediaPublicDescriptor | null;
};
export type SocialStoryHighlightItemListRow = SocialStoryArchiveListRow & {
  position: number;
};

export class SocialStoryExpansionRepository extends BaseRepository {
  private notBlocked(firstUserId: string, secondUserId: string) {
    return notExists(
      this.db
        .select({ id: socialBlocks.id })
        .from(socialBlocks)
        .where(
          or(
            and(
              eq(socialBlocks.blockerUserId, firstUserId),
              eq(socialBlocks.blockedUserId, secondUserId),
            ),
            and(
              eq(socialBlocks.blockerUserId, secondUserId),
              eq(socialBlocks.blockedUserId, firstUserId),
            ),
          ),
        ),
    );
  }

  async canAddCloseFriend(ownerUserId: string, memberUserId: string): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: socialFollows.id })
        .from(socialFollows)
        .where(
          and(
            eq(socialFollows.followerUserId, memberUserId),
            eq(socialFollows.followedUserId, ownerUserId),
            this.notBlocked(ownerUserId, memberUserId),
          ),
        )
        .limit(1);
      return row !== undefined;
    }, 'Failed to validate close friend membership');
  }

  async addCloseFriend(ownerUserId: string, memberUserId: string, createdAt: Date): Promise<void> {
    await this.execute(async () => {
      await this.db
        .insert(socialStoryCloseFriends)
        .values({ ownerUserId, memberUserId, createdAt })
        .onConflictDoNothing({
          target: [socialStoryCloseFriends.ownerUserId, socialStoryCloseFriends.memberUserId],
        });
    }, 'Failed to add close friend');
  }

  async removeCloseFriend(ownerUserId: string, memberUserId: string): Promise<void> {
    await this.execute(
      () =>
        this.db.delete(socialStoryCloseFriends).where(
          and(
            eq(socialStoryCloseFriends.ownerUserId, ownerUserId),
            eq(socialStoryCloseFriends.memberUserId, memberUserId),
          ),
        ),
      'Failed to remove close friend',
    );
  }

  async listCloseFriends(
    ownerUserId: string,
    limit: number,
    cursor?: SocialStoryExpansionCursor,
  ): Promise<SocialStoryCloseFriendListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialStoryCloseFriends.ownerUserId, ownerUserId),
        profileIsNotModerationRestricted(this.db, socialStoryCloseFriends.memberUserId),
        this.notBlocked(ownerUserId, socialStoryCloseFriends.memberUserId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialStoryCloseFriends.createdAt, cursor.createdAt),
            and(
              eq(socialStoryCloseFriends.createdAt, cursor.createdAt),
              lt(socialStoryCloseFriends.memberUserId, cursor.id),
            ),
          )!,
        );
      }
      return this.db
        .select({ membership: socialStoryCloseFriends, profile: socialProfiles })
        .from(socialStoryCloseFriends)
        .innerJoin(socialProfiles, eq(socialProfiles.userId, socialStoryCloseFriends.memberUserId))
        .where(and(...conditions))
        .orderBy(desc(socialStoryCloseFriends.createdAt), desc(socialStoryCloseFriends.memberUserId))
        .limit(limit);
    }, 'Failed to list close friends');
  }

  async listViewersOwned(
    ownerUserId: string,
    storyId: string,
    limit: number,
    cursor?: SocialStoryExpansionCursor,
  ): Promise<SocialStoryViewerListRow[] | null> {
    return this.execute(async () => {
      const [owned] = await this.db
        .select({ id: socialStories.id })
        .from(socialStories)
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, ownerUserId),
            isNull(socialStories.deletedAt),
          ),
        )
        .limit(1);
      if (!owned) return null;
      const conditions = [
        eq(socialStoryViews.storyId, storyId),
        ne(socialStoryViews.viewerUserId, ownerUserId),
        profileIsNotModerationRestricted(this.db, socialStoryViews.viewerUserId),
        this.notBlocked(ownerUserId, socialStoryViews.viewerUserId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialStoryViews.viewedAt, cursor.createdAt),
            and(
              eq(socialStoryViews.viewedAt, cursor.createdAt),
              lt(socialStoryViews.viewerUserId, cursor.id),
            ),
          )!,
        );
      }
      return this.db
        .select({ view: socialStoryViews, profile: socialProfiles })
        .from(socialStoryViews)
        .innerJoin(socialProfiles, eq(socialProfiles.userId, socialStoryViews.viewerUserId))
        .where(and(...conditions))
        .orderBy(desc(socialStoryViews.viewedAt), desc(socialStoryViews.viewerUserId))
        .limit(limit);
    }, 'Failed to list social story viewers');
  }

  async createReply(input: {
    storyId: string;
    authorUserId: string;
    body: string;
    createdAt: Date;
  }): Promise<SocialStoryReplyRow> {
    return this.execute(async () => {
      const [row] = await this.db.insert(socialStoryReplies).values(input).returning();
      if (!row) throw new Error('Story reply insert returned no row');
      return row;
    }, 'Failed to create story reply');
  }

  async listRepliesOwned(
    ownerUserId: string,
    storyId: string,
    limit: number,
    cursor?: SocialStoryExpansionCursor,
  ): Promise<SocialStoryReplyListRow[] | null> {
    return this.execute(async () => {
      const [owned] = await this.db
        .select({ id: socialStories.id })
        .from(socialStories)
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, ownerUserId),
            isNull(socialStories.deletedAt),
          ),
        )
        .limit(1);
      if (!owned) return null;
      const conditions = [
        eq(socialStoryReplies.storyId, storyId),
        isNull(socialStoryReplies.deletedAt),
        profileIsNotModerationRestricted(this.db, socialStoryReplies.authorUserId),
        this.notBlocked(ownerUserId, socialStoryReplies.authorUserId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialStoryReplies.createdAt, cursor.createdAt),
            and(
              eq(socialStoryReplies.createdAt, cursor.createdAt),
              lt(socialStoryReplies.id, cursor.id),
            ),
          )!,
        );
      }
      return this.db
        .select({ reply: socialStoryReplies, author: socialProfiles })
        .from(socialStoryReplies)
        .innerJoin(socialProfiles, eq(socialProfiles.userId, socialStoryReplies.authorUserId))
        .where(and(...conditions))
        .orderBy(desc(socialStoryReplies.createdAt), desc(socialStoryReplies.id))
        .limit(limit);
    }, 'Failed to list story replies');
  }

  async deleteReplyOwn(replyId: string, authorUserId: string, deletedAt: Date): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialStoryReplies)
        .set({ deletedAt })
        .where(
          and(
            eq(socialStoryReplies.id, replyId),
            eq(socialStoryReplies.authorUserId, authorUserId),
            isNull(socialStoryReplies.deletedAt),
          ),
        )
        .returning({ id: socialStoryReplies.id });
      return rows.length > 0;
    }, 'Failed to delete story reply');
  }

  async clearRepliesForStory(storyId: string): Promise<void> {
    await this.execute(
      () => this.db.delete(socialStoryReplies).where(eq(socialStoryReplies.storyId, storyId)),
      'Failed to clear story replies',
    );
  }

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
            and(eq(socialStories.archivedAt, cursor.createdAt), lt(socialStories.id, cursor.id)),
          )!,
        );
      }
      return this.db
        .select({ story: socialStories, author: socialProfiles, image: socialMediaAssets.publicDescriptor })
        .from(socialStories)
        .innerJoin(socialProfiles, eq(socialProfiles.userId, socialStories.userId))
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

  async archiveExpiredOwned(storyId: string, userId: string, archivedAt: Date): Promise<boolean> {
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

  async createHighlight(userId: string, title: string, now: Date): Promise<SocialStoryHighlightRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialStoryHighlights)
        .values({ userId, title, createdAt: now, updatedAt: now })
        .returning();
      if (!row) throw new Error('Story highlight insert returned no row');
      return row;
    }, 'Failed to create story highlight');
  }

  async listHighlightsOwned(userId: string): Promise<SocialStoryHighlightRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialStoryHighlights)
          .where(eq(socialStoryHighlights.userId, userId))
          .orderBy(desc(socialStoryHighlights.updatedAt), desc(socialStoryHighlights.id))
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
        .innerJoin(socialStories, eq(socialStories.id, socialStoryHighlightItems.storyId))
        .innerJoin(socialProfiles, eq(socialProfiles.userId, socialStories.userId))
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
        .orderBy(asc(socialStoryHighlightItems.position), asc(socialStoryHighlightItems.storyId))
        .limit(100);
    }, 'Failed to list story highlight items');
  }

  async deleteHighlightOwned(userId: string, highlightId: string): Promise<boolean> {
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
    await this.execute(
      () =>
        this.db
          .delete(socialStoryHighlightItems)
          .where(eq(socialStoryHighlightItems.storyId, storyId)),
      'Failed to clear story highlight items',
    );
  }

  async getPushPreference(userId: string): Promise<SocialStoryPushPreferenceRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialStoryPushPreferences)
        .where(eq(socialStoryPushPreferences.userId, userId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load story push preference');
  }

  async setPushPreference(
    userId: string,
    interactionPushEnabled: boolean,
    updatedAt: Date,
  ): Promise<SocialStoryPushPreferenceRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialStoryPushPreferences)
        .values({ userId, interactionPushEnabled, updatedAt })
        .onConflictDoUpdate({
          target: socialStoryPushPreferences.userId,
          set: { interactionPushEnabled, updatedAt },
        })
        .returning();
      if (!row) throw new Error('Story push preference upsert returned no row');
      return row;
    }, 'Failed to update story push preference');
  }
}
