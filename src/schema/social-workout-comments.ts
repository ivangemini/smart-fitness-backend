import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialWorkoutPosts } from './social-workout-posts.js';
import { users } from './users.js';

export const socialWorkoutComments = pgTable(
  'social_workout_comments',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    postId: uuid('post_id')
      .notNull()
      .references(() => socialWorkoutPosts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_workout_comments_user_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    index('social_workout_comments_post_created_idx').on(
      table.postId,
      table.createdAt,
      table.id,
    ),
    index('social_workout_comments_user_idx').on(table.userId),
    check(
      'social_workout_comments_body_length_check',
      sql`char_length(${table.body}) between 1 and 500`,
    ),
  ],
);

export type SocialWorkoutCommentRow =
  typeof socialWorkoutComments.$inferSelect;
