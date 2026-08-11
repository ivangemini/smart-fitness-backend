import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialStories } from './social-stories.js';
import { users } from './users.js';

export const socialStoryLikes = pgTable(
  'social_story_likes',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    storyId: uuid('story_id')
      .notNull()
      .references(() => socialStories.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_story_likes_story_user_unique').on(
      table.storyId,
      table.userId,
    ),
    index('social_story_likes_story_idx').on(table.storyId),
    index('social_story_likes_user_idx').on(table.userId),
  ],
);

export type SocialStoryLikeRow = typeof socialStoryLikes.$inferSelect;
