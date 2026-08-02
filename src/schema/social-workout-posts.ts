import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';
import { workoutSessions } from './fitness/workout-sessions.js';
import { socialMediaAssets } from './social-media-assets.js';

export type SocialWorkoutPostSetSnapshotV1 = {
  weight?: number;
  reps?: number;
  rpe?: number;
};

export type SocialWorkoutPostExerciseSnapshotV1 = {
  name: string;
  sets?: SocialWorkoutPostSetSnapshotV1[];
};

export type SocialWorkoutPostSnapshotV1 = {
  schemaVersion: 1;
  title?: string;
  durationMinutes?: number;
  exercises?: SocialWorkoutPostExerciseSnapshotV1[];
  totalVolume?: number;
};

export const socialWorkoutPosts = pgTable(
  'social_workout_posts',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sourceWorkoutSessionId: uuid('source_workout_session_id').references(
      () => workoutSessions.id,
      { onDelete: 'set null' },
    ),
    sourceWorkoutRevision: bigint('source_workout_revision', {
      mode: 'bigint',
    }).notNull(),
    snapshotVersion: integer('snapshot_version').notNull().default(1),
    snapshot: jsonb('snapshot').$type<SocialWorkoutPostSnapshotV1>().notNull(),
    caption: text('caption'),
    mediaAssetId: uuid('media_asset_id').references(
      () => socialMediaAssets.id,
      {
        onDelete: 'set null',
      },
    ),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('social_workout_posts_user_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    uniqueIndex('social_workout_posts_media_asset_unique')
      .on(table.mediaAssetId)
      .where(sql`${table.mediaAssetId} is not null`),
    index('social_workout_posts_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('social_workout_posts_source_session_idx').on(
      table.sourceWorkoutSessionId,
    ),
    check(
      'social_workout_posts_snapshot_version_check',
      sql`${table.snapshotVersion} = 1`,
    ),
    check(
      'social_workout_posts_caption_length_check',
      sql`${table.caption} is null or char_length(${table.caption}) <= 1000`,
    ),
  ],
);

export type SocialWorkoutPostRow = typeof socialWorkoutPosts.$inferSelect;
export type NewSocialWorkoutPostRow = typeof socialWorkoutPosts.$inferInsert;
