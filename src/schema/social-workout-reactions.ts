import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialWorkoutPosts } from './social-workout-posts.js';
import { users } from './users.js';

export const socialWorkoutReactions = pgTable(
  'social_workout_reactions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    postId: uuid('post_id')
      .notNull()
      .references(() => socialWorkoutPosts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_workout_reactions_post_user_unique').on(
      table.postId,
      table.userId,
    ),
    index('social_workout_reactions_post_idx').on(table.postId),
    index('social_workout_reactions_user_idx').on(table.userId),
  ],
);

export type SocialWorkoutReactionRow =
  typeof socialWorkoutReactions.$inferSelect;
