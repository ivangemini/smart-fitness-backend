import { and, desc, eq, isNull, lt, notExists, or, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  commentIsNotModerationRestricted,
  postIsNotModerationRestricted,
  profileIsNotModerationRestricted,
} from './social-moderation-visibility.js';
import { socialBlocks } from '../schema/social-graph.js';
import {
  socialNotifications,
  type SocialNotificationRow,
  type SocialNotificationType,
} from '../schema/social-notifications.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';

export type CreateSocialNotificationInput = {
  userId: string;
  actorUserId: string;
  type: SocialNotificationType;
  postId?: string | null;
  commentId?: string | null;
  storyId?: string | null;
  dedupeKey: string;
};

export type SocialNotificationCursor = {
  createdAt: Date;
  id: string;
};

export type SocialNotificationListRow = {
  notification: SocialNotificationRow;
  actor: SocialProfileRow;
};

export class SocialNotificationRepository extends BaseRepository {
  async create(
    input: CreateSocialNotificationInput,
  ): Promise<SocialNotificationRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(socialNotifications)
        .values({
          userId: input.userId,
          actorUserId: input.actorUserId,
          type: input.type,
          postId: input.postId ?? null,
          commentId: input.commentId ?? null,
          storyId: input.storyId ?? null,
          dedupeKey: input.dedupeKey,
        })
        .onConflictDoNothing({
          target: [socialNotifications.userId, socialNotifications.dedupeKey],
        })
        .returning();
      if (created) return created;

      const [existing] = await this.db
        .select()
        .from(socialNotifications)
        .where(
          and(
            eq(socialNotifications.userId, input.userId),
            eq(socialNotifications.dedupeKey, input.dedupeKey),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new Error('Social notification insert returned no row');
      }
      return existing;
    }, 'Failed to create social notification');
  }

  async listByUserId(
    userId: string,
    limit: number,
    cursor?: SocialNotificationCursor,
  ): Promise<SocialNotificationListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialNotifications.userId, userId),
        profileIsNotModerationRestricted(
          this.db,
          socialNotifications.actorUserId,
        ),
        or(
          isNull(socialNotifications.postId),
          postIsNotModerationRestricted(this.db, socialNotifications.postId),
        )!,
        or(
          isNull(socialNotifications.commentId),
          commentIsNotModerationRestricted(
            this.db,
            socialNotifications.commentId,
          ),
        )!,
        notExists(
          this.db
            .select({ id: socialBlocks.id })
            .from(socialBlocks)
            .where(
              or(
                and(
                  eq(socialBlocks.blockerUserId, userId),
                  eq(
                    socialBlocks.blockedUserId,
                    socialNotifications.actorUserId,
                  ),
                ),
                and(
                  eq(
                    socialBlocks.blockerUserId,
                    socialNotifications.actorUserId,
                  ),
                  eq(socialBlocks.blockedUserId, userId),
                ),
              ),
            ),
        ),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialNotifications.createdAt, cursor.createdAt),
            and(
              eq(socialNotifications.createdAt, cursor.createdAt),
              lt(socialNotifications.id, cursor.id),
            ),
          )!,
        );
      }

      return this.db
        .select({ notification: socialNotifications, actor: socialProfiles })
        .from(socialNotifications)
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialNotifications.actorUserId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialNotifications.createdAt),
          desc(socialNotifications.id),
        )
        .limit(limit);
    }, 'Failed to list visible social notifications');
  }

  async getByIdForUser(
    userId: string,
    notificationId: string,
  ): Promise<SocialNotificationListRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ notification: socialNotifications, actor: socialProfiles })
        .from(socialNotifications)
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialNotifications.actorUserId),
        )
        .where(
          and(
            eq(socialNotifications.id, notificationId),
            eq(socialNotifications.userId, userId),
            profileIsNotModerationRestricted(
              this.db,
              socialNotifications.actorUserId,
            ),
            or(
              isNull(socialNotifications.postId),
              postIsNotModerationRestricted(
                this.db,
                socialNotifications.postId,
              ),
            )!,
            or(
              isNull(socialNotifications.commentId),
              commentIsNotModerationRestricted(
                this.db,
                socialNotifications.commentId,
              ),
            )!,
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social notification');
  }

  async markRead(userId: string, notificationId: string): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialNotifications)
        .set({
          readAt: sql`coalesce(${socialNotifications.readAt}, now())`,
        })
        .where(
          and(
            eq(socialNotifications.id, notificationId),
            eq(socialNotifications.userId, userId),
          ),
        )
        .returning({ id: socialNotifications.id });
      return rows.length > 0;
    }, 'Failed to mark social notification read');
  }

  async deleteByDedupeKey(
    userId: string,
    dedupeKey: string,
  ): Promise<SocialNotificationRow | null> {
    return this.execute(async () => {
      const [deleted] = await this.db
        .delete(socialNotifications)
        .where(
          and(
            eq(socialNotifications.userId, userId),
            eq(socialNotifications.dedupeKey, dedupeKey),
          ),
        )
        .returning();
      return deleted ?? null;
    }, 'Failed to delete social notification');
  }

  async clearForStory(storyId: string): Promise<SocialNotificationRow[]> {
    return this.execute(
      () =>
        this.db
          .delete(socialNotifications)
          .where(eq(socialNotifications.storyId, storyId))
          .returning(),
      'Failed to clear social story notifications',
    );
  }

  async clearBetweenUsers(
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    return this.execute(async () => {
      await this.db
        .delete(socialNotifications)
        .where(
          or(
            and(
              eq(socialNotifications.userId, firstUserId),
              eq(socialNotifications.actorUserId, secondUserId),
            ),
            and(
              eq(socialNotifications.userId, secondUserId),
              eq(socialNotifications.actorUserId, firstUserId),
            ),
          ),
        );
    }, 'Failed to clear social notifications between users');
  }
}
