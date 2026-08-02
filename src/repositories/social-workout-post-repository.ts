import { and, asc, desc, eq, isNull, lt, notExists, or } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  postIsNotModerationRestricted,
  profileIsNotModerationRestricted,
} from './social-moderation-visibility.js';
import { workoutSessionExercises } from '../schema/fitness/workout-session-exercises.js';
import {
  workoutSessions,
  type WorkoutSessionRow,
} from '../schema/fitness/workout-sessions.js';
import { workoutSets } from '../schema/fitness/workout-sets.js';
import { socialBlocks, socialFollows } from '../schema/social-graph.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';
import {
  socialWorkoutPosts,
  type SocialWorkoutPostRow,
  type SocialWorkoutPostSnapshotV1,
} from '../schema/social-workout-posts.js';

export type SocialWorkoutSourceSet = {
  exerciseId: string;
  exerciseName: string;
  exerciseOrder: number;
  setOrder: number;
  weight: number;
  reps: number;
  completed: boolean;
  actualRpe: number | null;
};

export type SocialWorkoutSource = {
  session: WorkoutSessionRow;
  sets: SocialWorkoutSourceSet[];
};

export type CreateSocialWorkoutPostInput = {
  userId: string;
  sourceWorkoutSessionId: string;
  sourceWorkoutRevision: bigint;
  snapshot: SocialWorkoutPostSnapshotV1;
  caption: string | null;
  mediaAssetId: string | null;
  idempotencyKey: string;
};

export type SocialWorkoutPostCursor = {
  createdAt: Date;
  id: string;
};

export type SocialWorkoutFeedRow = {
  post: SocialWorkoutPostRow;
  author: SocialProfileRow;
};

export class SocialWorkoutPostRepository extends BaseRepository {
  async loadOwnedSource(
    userId: string,
    workoutSessionId: string,
  ): Promise<SocialWorkoutSource | null> {
    return this.execute(async () => {
      const [session] = await this.db
        .select()
        .from(workoutSessions)
        .where(
          and(
            eq(workoutSessions.id, workoutSessionId),
            eq(workoutSessions.userId, userId),
            isNull(workoutSessions.deletedAt),
          ),
        )
        .limit(1);
      if (!session) return null;

      const sets = await this.db
        .select({
          exerciseId: workoutSets.exerciseId,
          exerciseName: workoutSets.exerciseName,
          exerciseOrder: workoutSessionExercises.exerciseOrder,
          setOrder: workoutSets.setOrder,
          weight: workoutSets.weight,
          reps: workoutSets.reps,
          completed: workoutSets.completed,
          actualRpe: workoutSets.actualRpe,
        })
        .from(workoutSets)
        .innerJoin(
          workoutSessionExercises,
          eq(workoutSets.workoutSessionExerciseId, workoutSessionExercises.id),
        )
        .where(
          and(
            eq(workoutSets.workoutSessionId, workoutSessionId),
            eq(workoutSets.userId, userId),
          ),
        )
        .orderBy(
          asc(workoutSessionExercises.exerciseOrder),
          asc(workoutSets.setOrder),
        );

      return { session, sets };
    }, 'Failed to load workout source for social post');
  }

  async getById(postId: string): Promise<SocialWorkoutPostRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialWorkoutPosts)
        .where(
          and(
            eq(socialWorkoutPosts.id, postId),
            isNull(socialWorkoutPosts.deletedAt),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutPosts.userId,
            ),
            postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social workout post');
  }

  async getOwnedById(
    postId: string,
    userId: string,
  ): Promise<SocialWorkoutPostRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialWorkoutPosts)
        .where(
          and(
            eq(socialWorkoutPosts.id, postId),
            eq(socialWorkoutPosts.userId, userId),
            isNull(socialWorkoutPosts.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned social workout post');
  }

  async getByMediaAssetId(
    mediaAssetId: string,
  ): Promise<SocialWorkoutPostRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialWorkoutPosts)
        .where(eq(socialWorkoutPosts.mediaAssetId, mediaAssetId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load workout post by media asset');
  }

  async getByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<SocialWorkoutPostRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialWorkoutPosts)
        .where(
          and(
            eq(socialWorkoutPosts.userId, userId),
            eq(socialWorkoutPosts.idempotencyKey, idempotencyKey),
            profileIsNotModerationRestricted(
              this.db,
              socialWorkoutPosts.userId,
            ),
            postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible idempotent social workout post');
  }

  async create(
    input: CreateSocialWorkoutPostInput,
  ): Promise<SocialWorkoutPostRow> {
    return this.execute(async () => {
      const existing = await this.getByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (existing) return existing;

      const [row] = await this.db
        .insert(socialWorkoutPosts)
        .values({
          userId: input.userId,
          sourceWorkoutSessionId: input.sourceWorkoutSessionId,
          sourceWorkoutRevision: input.sourceWorkoutRevision,
          snapshotVersion: 1,
          snapshot: input.snapshot,
          caption: input.caption,
          mediaAssetId: input.mediaAssetId,
          idempotencyKey: input.idempotencyKey,
        })
        .onConflictDoNothing({
          target: [
            socialWorkoutPosts.userId,
            socialWorkoutPosts.idempotencyKey,
          ],
        })
        .returning();
      if (row) return row;

      const replayed = await this.getByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!replayed) {
        throw new Error('Social workout post insert returned no visible row');
      }
      return replayed;
    }, 'Failed to create social workout post');
  }

  async listByUserId(
    userId: string,
    limit: number,
    cursor?: SocialWorkoutPostCursor,
  ): Promise<SocialWorkoutPostRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialWorkoutPosts.userId, userId),
        isNull(socialWorkoutPosts.deletedAt),
        profileIsNotModerationRestricted(this.db, socialWorkoutPosts.userId),
        postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialWorkoutPosts.createdAt, cursor.createdAt),
            and(
              eq(socialWorkoutPosts.createdAt, cursor.createdAt),
              lt(socialWorkoutPosts.id, cursor.id),
            ),
          )!,
        );
      }

      return this.db
        .select()
        .from(socialWorkoutPosts)
        .where(and(...conditions))
        .orderBy(
          desc(socialWorkoutPosts.createdAt),
          desc(socialWorkoutPosts.id),
        )
        .limit(limit);
    }, 'Failed to list visible social workout posts');
  }

  async listFollowingFeed(
    viewerUserId: string,
    limit: number,
    cursor?: SocialWorkoutPostCursor,
  ): Promise<SocialWorkoutFeedRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialFollows.followerUserId, viewerUserId),
        isNull(socialWorkoutPosts.deletedAt),
        profileIsNotModerationRestricted(this.db, socialWorkoutPosts.userId),
        postIsNotModerationRestricted(this.db, socialWorkoutPosts.id),
        notExists(
          this.db
            .select({ id: socialBlocks.id })
            .from(socialBlocks)
            .where(
              or(
                and(
                  eq(socialBlocks.blockerUserId, viewerUserId),
                  eq(socialBlocks.blockedUserId, socialWorkoutPosts.userId),
                ),
                and(
                  eq(socialBlocks.blockerUserId, socialWorkoutPosts.userId),
                  eq(socialBlocks.blockedUserId, viewerUserId),
                ),
              ),
            ),
        ),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialWorkoutPosts.createdAt, cursor.createdAt),
            and(
              eq(socialWorkoutPosts.createdAt, cursor.createdAt),
              lt(socialWorkoutPosts.id, cursor.id),
            ),
          )!,
        );
      }

      return this.db
        .select({ post: socialWorkoutPosts, author: socialProfiles })
        .from(socialWorkoutPosts)
        .innerJoin(
          socialFollows,
          eq(socialFollows.followedUserId, socialWorkoutPosts.userId),
        )
        .innerJoin(
          socialProfiles,
          eq(socialProfiles.userId, socialWorkoutPosts.userId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialWorkoutPosts.createdAt),
          desc(socialWorkoutPosts.id),
        )
        .limit(limit);
    }, 'Failed to list visible following workout feed');
  }

  async softDeleteOwned(postId: string, userId: string): Promise<boolean> {
    return this.execute(async () => {
      const rows = await this.db
        .update(socialWorkoutPosts)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(socialWorkoutPosts.id, postId),
            eq(socialWorkoutPosts.userId, userId),
            isNull(socialWorkoutPosts.deletedAt),
          ),
        )
        .returning({ id: socialWorkoutPosts.id });
      return rows.length > 0;
    }, 'Failed to delete social workout post');
  }
}
