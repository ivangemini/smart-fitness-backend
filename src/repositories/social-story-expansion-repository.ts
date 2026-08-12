import {
  and,
  desc,
  eq,
  exists,
  isNull,
  lt,
  ne,
  notExists,
  or,
  type SQLWrapper,
} from 'drizzle-orm';

import { socialBlocks, socialFollows } from '../schema/social-graph.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';
import {
  socialStoryCloseFriends,
  socialStoryPushPreferences,
  socialStoryReplies,
  type SocialStoryCloseFriendRow,
  type SocialStoryPushPreferenceRow,
  type SocialStoryReplyRow,
} from '../schema/social-story-expansion.js';
import {
  socialStories,
  socialStoryViews,
  type SocialStoryViewRow,
} from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';

export type SocialStoryExpansionCursor = {
  createdAt: Date;
  id: string;
};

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

export type SocialStoryReplyDeleteTarget = {
  reply: SocialStoryReplyRow;
  storyOwnerUserId: string;
};

export class SocialStoryExpansionRepository extends BaseRepository {
  private notBlocked(
    firstUserId: string | SQLWrapper,
    secondUserId: string | SQLWrapper,
  ) {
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

  async canAddCloseFriend(
    ownerUserId: string,
    memberUserId: string,
  ): Promise<boolean> {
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

  async addCloseFriend(
    ownerUserId: string,
    memberUserId: string,
    createdAt: Date,
  ): Promise<SocialStoryCloseFriendRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(socialStoryCloseFriends)
        .values({ ownerUserId, memberUserId, createdAt })
        .onConflictDoNothing({
          target: [
            socialStoryCloseFriends.ownerUserId,
            socialStoryCloseFriends.memberUserId,
          ],
        })
        .returning();
      if (created) return created;
      const [existing] = await this.db
        .select()
        .from(socialStoryCloseFriends)
        .where(
          and(
            eq(socialStoryCloseFriends.ownerUserId, ownerUserId),
            eq(socialStoryCloseFriends.memberUserId, memberUserId),
          ),
        )
        .limit(1);
      if (!existing) throw new Error('Close friend insert returned no row');
      return existing;
    }, 'Failed to add close friend');
  }

  async removeCloseFriend(
    ownerUserId: string,
    memberUserId: string,
  ): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryCloseFriends)
        .where(
          and(
            eq(socialStoryCloseFriends.ownerUserId, ownerUserId),
            eq(socialStoryCloseFriends.memberUserId, memberUserId),
          ),
        );
    }, 'Failed to remove close friend');
  }

  async clearCloseFriendMembershipBetween(
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    await this.execute(async () => {
      await this.db
        .delete(socialStoryCloseFriends)
        .where(
          or(
            and(
              eq(socialStoryCloseFriends.ownerUserId, firstUserId),
              eq(socialStoryCloseFriends.memberUserId, secondUserId),
            ),
            and(
              eq(socialStoryCloseFriends.ownerUserId, secondUserId),
              eq(socialStoryCloseFriends.memberUserId, firstUserId),
            ),
          ),
        );
    }, 'Failed to clear close friend membership');
  }

  async listCloseFriends(
    ownerUserId: string,
    limit: number,
    cursor?: SocialStoryExpansionCursor,
  ): Promise<SocialStoryCloseFriendListRow[]> {
    return this.execute(async () => {
      const stillFollowing = exists(
        this.db
          .select({ id: socialFollows.id })
          .from(socialFollows)
          .where(
            and(
              eq(
                socialFollows.followerUserId,
                socialStoryCloseFriends.memberUserId,
              ),
              eq(socialFollows.followedUserId, ownerUserId),
            ),
          ),
      );
      const conditions = [
        eq(socialStoryCloseFriends.ownerUserId, ownerUserId),
        stillFollowing,
        profileIsNotModerationRestricted(
          this.db,
          socialStoryCloseFriends.memberUserId,
        ),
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
        .select({
          membership: socialStoryCloseFriends,
          profile: socialProfiles,
        })
        .from(socialStoryCloseFriends)
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialStoryCloseFriends.memberUserId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialStoryCloseFriends.createdAt),
          desc(socialStoryCloseFriends.memberUserId),
        )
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
        profileIsNotModerationRestricted(
          this.db,
          socialStoryViews.viewerUserId,
        ),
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
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialStoryViews.viewerUserId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialStoryViews.viewedAt),
          desc(socialStoryViews.viewerUserId),
        )
        .limit(limit);
    }, 'Failed to list social story viewers');
  }

  async createReply(input: {
    storyId: string;
    authorUserId: string;
    idempotencyKey: string;
    body: string;
    createdAt: Date;
  }): Promise<SocialStoryReplyRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(socialStoryReplies)
        .values(input)
        .onConflictDoNothing({
          target: [
            socialStoryReplies.authorUserId,
            socialStoryReplies.storyId,
            socialStoryReplies.idempotencyKey,
          ],
        })
        .returning();
      if (created) return created;
      const [existing] = await this.db
        .select()
        .from(socialStoryReplies)
        .where(
          and(
            eq(socialStoryReplies.storyId, input.storyId),
            eq(socialStoryReplies.authorUserId, input.authorUserId),
            eq(socialStoryReplies.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (!existing) throw new Error('Story reply insert returned no row');
      return existing;
    }, 'Failed to create story reply');
  }

  async getReplyForAuthor(
    replyId: string,
    authorUserId: string,
  ): Promise<SocialStoryReplyDeleteTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          reply: socialStoryReplies,
          storyOwnerUserId: socialStories.userId,
        })
        .from(socialStoryReplies)
        .innerJoin(
          socialStories,
          eq(socialStories.id, socialStoryReplies.storyId),
        )
        .where(
          and(
            eq(socialStoryReplies.id, replyId),
            eq(socialStoryReplies.authorUserId, authorUserId),
            isNull(socialStoryReplies.deletedAt),
            isNull(socialStories.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load story reply for author');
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
        profileIsNotModerationRestricted(
          this.db,
          socialStoryReplies.authorUserId,
        ),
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
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialStoryReplies.authorUserId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialStoryReplies.createdAt),
          desc(socialStoryReplies.id),
        )
        .limit(limit);
    }, 'Failed to list story replies');
  }

  async deleteReplyOwn(
    replyId: string,
    authorUserId: string,
    deletedAt: Date,
  ): Promise<boolean> {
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
    await this.execute(async () => {
      await this.db
        .delete(socialStoryReplies)
        .where(eq(socialStoryReplies.storyId, storyId));
    }, 'Failed to clear story replies');
  }

  async getPushPreference(
    userId: string,
  ): Promise<SocialStoryPushPreferenceRow | null> {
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
