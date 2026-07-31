import {
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  notExists,
  or,
} from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  commentIsNotModerationRestricted,
  postIsNotModerationRestricted,
  profileIsNotModerationRestricted,
} from './social-moderation-visibility.js';
import {
  socialBlocks,
  socialFollows,
} from '../schema/social-graph.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';
import {
  socialWorkoutComments,
  type SocialWorkoutCommentRow,
} from '../schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';

export type CreateSocialWorkoutCommentInput = {
  postId: string;
  userId: string;
  body: string;
  idempotencyKey: string;
};

export type SocialWorkoutCommentCursor = {
  createdAt: Date;
  id: string;
};

export type SocialWorkoutCommentListRow = {
  comment: SocialWorkoutCommentRow;
  author: SocialProfileRow;
};

export type SocialWorkoutCommentDeleteTarget = {
  commentUserId: string;
  postUserId: string;
};

export class SocialWorkoutCommentRepository extends BaseRepository {
  async getByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<SocialWorkoutCommentRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialWorkoutComments)
        .where(
          and(
            eq(socialWorkoutComments.userId, userId),
            eq(socialWorkoutComments.idempotencyKey, idempotencyKey),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutComments.userId,
            ),
            postIsNotModerationRestricted(
              this.db,
              socialWorkoutComments.postId,
            ),
            commentIsNotModerationRestricted(
              this.db,
              socialWorkoutComments.id,
            ),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible idempotent social workout comment');
  }

  async create(
    input: CreateSocialWorkoutCommentInput,
  ): Promise<SocialWorkoutCommentRow> {
    return this.execute(async () => {
      const existing = await this.getByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (existing) return existing;

      const [row] = await this.db
        .insert(socialWorkoutComments)
        .values(input)
        .onConflictDoNothing({
          target: [
            socialWorkoutComments.userId,
            socialWorkoutComments.idempotencyKey,
          ],
        })
        .returning();
      if (row) return row;

      const replayed = await this.getByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!replayed) {
        throw new Error('Social workout comment insert returned no visible row');
      }
      return replayed;
    }, 'Failed to create social workout comment');
  }

  async listByPostId(
    postId: string,
    viewerUserId: string,
    limit: number,
    cursor?: SocialWorkoutCommentCursor,
  ): Promise<SocialWorkoutCommentListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialWorkoutComments.postId, postId),
        isNull(socialWorkoutPosts.deletedAt),
        profileIsNotModerationRestricted(
          this.db,
          socialWorkoutComments.userId,
        ),
        profileIsNotModerationRestricted(this.db, socialWorkoutPosts.userId),
        postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
        commentIsNotModerationRestricted(
          this.db,
          socialWorkoutComments.id,
        ),
        or(
          eq(socialWorkoutComments.userId, viewerUserId),
          eq(socialProfiles.visibility, 'public'),
          exists(
            this.db
              .select({ id: socialFollows.id })
              .from(socialFollows)
              .where(
                and(
                  eq(socialFollows.followerUserId, viewerUserId),
                  eq(
                    socialFollows.followedUserId,
                    socialWorkoutComments.userId,
                  ),
                ),
              ),
          ),
        )!,
        notExists(
          this.db
            .select({ id: socialBlocks.id })
            .from(socialBlocks)
            .where(
              or(
                and(
                  eq(socialBlocks.blockerUserId, viewerUserId),
                  eq(
                    socialBlocks.blockedUserId,
                    socialWorkoutComments.userId,
                  ),
                ),
                and(
                  eq(
                    socialBlocks.blockerUserId,
                    socialWorkoutComments.userId,
                  ),
                  eq(socialBlocks.blockedUserId, viewerUserId),
                ),
              ),
            ),
        ),
      ];
      if (cursor) {
        conditions.push(
          or(
            gt(socialWorkoutComments.createdAt, cursor.createdAt),
            and(
              eq(socialWorkoutComments.createdAt, cursor.createdAt),
              gt(socialWorkoutComments.id, cursor.id),
            ),
          )!,
        );
      }

      return this.db
        .select({ comment: socialWorkoutComments, author: socialProfiles })
        .from(socialWorkoutComments)
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialWorkoutComments.userId),
        )
        .innerJoin(
          socialWorkoutPosts,
          eq(socialWorkoutPosts.id, socialWorkoutComments.postId),
        )
        .where(and(...conditions))
        .orderBy(
          asc(socialWorkoutComments.createdAt),
          asc(socialWorkoutComments.id),
        )
        .limit(limit);
    }, 'Failed to list visible social workout comments');
  }

  async getDeleteTarget(
    postId: string,
    commentId: string,
  ): Promise<SocialWorkoutCommentDeleteTarget | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          commentUserId: socialWorkoutComments.userId,
          postUserId: socialWorkoutPosts.userId,
        })
        .from(socialWorkoutComments)
        .innerJoin(
          socialWorkoutPosts,
          eq(socialWorkoutPosts.id, socialWorkoutComments.postId),
        )
        .where(
          and(
            eq(socialWorkoutComments.id, commentId),
            eq(socialWorkoutComments.postId, postId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load social workout comment delete target');
  }

  async deleteById(postId: string, commentId: string): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .delete(socialWorkoutComments)
        .where(
          and(
            eq(socialWorkoutComments.id, commentId),
            eq(socialWorkoutComments.postId, postId),
          ),
        )
        .returning({ id: socialWorkoutComments.id });
      return rows.length > 0;
    }, 'Failed to delete social workout comment');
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
        .delete(socialWorkoutComments)
        .where(
          or(
            and(
              eq(socialWorkoutComments.userId, firstUserId),
              inArray(socialWorkoutComments.postId, secondUserPosts),
            ),
            and(
              eq(socialWorkoutComments.userId, secondUserId),
              inArray(socialWorkoutComments.postId, firstUserPosts),
            ),
          ),
        );
    }, 'Failed to clear social workout comments between users');
  }
}
