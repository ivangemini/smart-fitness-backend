import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialStories } from './social-stories.js';
import { users } from './users.js';

export const SOCIAL_STORY_REACTION_TYPES = [
  'love',
  'fire',
  'strong',
  'clap',
] as const;
export type SocialStoryReactionType =
  (typeof SOCIAL_STORY_REACTION_TYPES)[number];

export const socialStoryReactions = pgTable(
  'social_story_reactions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    storyId: uuid('story_id')
      .notNull()
      .references(() => socialStories.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: varchar('reaction', { length: 16 })
      .notNull()
      .$type<SocialStoryReactionType>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_story_reactions_story_user_unique').on(
      table.storyId,
      table.userId,
    ),
    index('social_story_reactions_story_idx').on(table.storyId),
    index('social_story_reactions_user_idx').on(table.userId),
    check(
      'social_story_reactions_type_check',
      sql`${table.reaction} in ('love', 'fire', 'strong', 'clap')`,
    ),
  ],
);

export type SocialStoryReactionRow = typeof socialStoryReactions.$inferSelect;
