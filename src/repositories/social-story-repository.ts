import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  isNotNull,
  isNull,
  lt,
  lte,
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
import { socialStoryCloseFriends } from '../schema/social-story-expansion.js';
import {
  socialStories,
  socialStoryViews,
  type SocialStoryAudience,
  type SocialStoryOverlayPlacement,
  type SocialStoryRow,
} from '../schema/social-stories.js';
import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';

export type CreateSocialStoryRowInput = {
  userId: string;
  mediaAssetId: string;
  idempotencyKey: string;
  caption: string | null;
  overlayText: string | null;
  overlayPlacement: SocialStoryOverlayPlacement | null;
  audience: SocialStoryAudience;
  createdAt: Date;
  expiresAt: Date;
};

export type SocialStoryCursor = {
  createdAt: Date;
  id: string;
};

export type SocialStoryFeedRow = {
  story: SocialStoryRow;
  author: SocialProfileRow;
  image: SocialMediaPublicDescriptor | null;
  viewedAt: Date | null;
};

export class SocialStoryRepository extends BaseRepository {
  async getOwnedById(
    storyId: string,
    userId: string,
  ): Promise<SocialStoryRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialStories)
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, userId),
            isNull(socialStories.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned social story');
  }

  async getByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<SocialStoryRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialStories)
        .where(
          and(
            eq(socialStories.userId, userId),
            eq(socialStories.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent social story');
  }

  async getByMediaAssetId(
    mediaAssetId: string,
  ): Promise<SocialStoryRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialStories)
        .where(eq(socialStories.mediaAssetId, mediaAssetId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load story by media asset');
  }

  async create(input: CreateSocialStoryRowInput): Promise<SocialStoryRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(socialStories)
        .values(input)
        .onConflictDoNothing({
          target: [socialStories.userId, socialStories.idempotencyKey],
        })
        .returning();
      if (created) return created;
      const existing = await this.getByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!existing) throw new Error('Social story insert returned no row');
      return existing;
    }, 'Failed to create social story');
  }

  async getActiveForViewer(
    viewerUserId: string,
    storyId: string,
    now: Date,
  ): Promise<SocialStoryFeedRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          story: socialStories,
          author: socialProfiles,
          image: socialMediaAssets.publicDescriptor,
          viewedAt: socialStoryViews.viewedAt,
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
        .leftJoin(
          socialStoryViews,
          and(
            eq(socialStoryViews.storyId, socialStories.id),
            eq(socialStoryViews.viewerUserId, viewerUserId),
          ),
        )
        .where(
          and(
            eq(socialStories.id, storyId),
            isNull(socialStories.deletedAt),
            gt(socialStories.expiresAt, now),
            this.visibleToViewer(viewerUserId),
            profileIsNotModerationRestricted(this.db, socialStories.userId),
            this.notBlocked(viewerUserId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load active social story');
  }

  async listHome(
    viewerUserId: string,
    now: Date,
    limit: number,
    cursor?: SocialStoryCursor,
  ): Promise<SocialStoryFeedRow[]> {
    return this.execute(async () => {
      const conditions = [
        isNull(socialStories.deletedAt),
        gt(socialStories.expiresAt, now),
        this.visibleToViewer(viewerUserId),
        profileIsNotModerationRestricted(this.db, socialStories.userId),
        this.notBlocked(viewerUserId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialStories.createdAt, cursor.createdAt),
            and(
              eq(socialStories.createdAt, cursor.createdAt),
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
          viewedAt: socialStoryViews.viewedAt,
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
        .leftJoin(
          socialStoryViews,
          and(
            eq(socialStoryViews.storyId, socialStories.id),
            eq(socialStoryViews.viewerUserId, viewerUserId),
          ),
        )
        .where(and(...conditions))
        .orderBy(desc(socialStories.createdAt), desc(socialStories.id))
        .limit(limit);
    }, 'Failed to list active social stories');
  }

  async listExpired(now: Date, limit: number): Promise<SocialStoryRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialStories)
          .where(
            and(
              isNull(socialStories.deletedAt),
              isNull(socialStories.archivedAt),
              lte(socialStories.expiresAt, now),
            ),
          )
          .orderBy(asc(socialStories.expiresAt), asc(socialStories.id))
          .limit(limit),
      'Failed to list expired social stories',
    );
  }

  async markViewed(
    storyId: string,
    viewerUserId: string,
    viewedAt: Date,
  ): Promise<void> {
    await this.execute(async () => {
      await this.db
        .insert(socialStoryViews)
        .values({ storyId, viewerUserId, viewedAt })
        .onConflictDoNothing({
          target: [socialStoryViews.storyId, socialStoryViews.viewerUserId],
        });
    }, 'Failed to mark social story viewed');
  }

  async softDeleteOwned(
    storyId: string,
    userId: string,
    deletedAt: Date,
  ): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialStories)
        .set({ deletedAt })
        .where(
          and(
            eq(socialStories.id, storyId),
            eq(socialStories.userId, userId),
            isNull(socialStories.deletedAt),
          ),
        )
        .returning({ id: socialStories.id });
      return rows.length > 0;
    }, 'Failed to delete owned social story');
  }

  private visibleToViewer(viewerUserId: string) {
    return or(
      eq(socialStories.userId, viewerUserId),
      and(
        exists(
          this.db
            .select({ id: socialFollows.id })
            .from(socialFollows)
            .where(
              and(
                eq(socialFollows.followerUserId, viewerUserId),
                eq(socialFollows.followedUserId, socialStories.userId),
              ),
            ),
        ),
        or(
          eq(socialStories.audience, 'following'),
          and(
            eq(socialStories.audience, 'close_friends'),
            exists(
              this.db
                .select({ ownerUserId: socialStoryCloseFriends.ownerUserId })
                .from(socialStoryCloseFriends)
                .where(
                  and(
                    eq(
                      socialStoryCloseFriends.ownerUserId,
                      socialStories.userId,
                    ),
                    eq(
                      socialStoryCloseFriends.memberUserId,
                      viewerUserId,
                    ),
                  ),
                ),
            ),
          ),
        ),
      ),
    )!;
  }

  private notBlocked(viewerUserId: string) {
    return notExists(
      this.db
        .select({ id: socialBlocks.id })
        .from(socialBlocks)
        .where(
          or(
            and(
              eq(socialBlocks.blockerUserId, viewerUserId),
              eq(socialBlocks.blockedUserId, socialStories.userId),
            ),
            and(
              eq(socialBlocks.blockerUserId, socialStories.userId),
              eq(socialBlocks.blockedUserId, viewerUserId),
            ),
          ),
        ),
    );
  }
}