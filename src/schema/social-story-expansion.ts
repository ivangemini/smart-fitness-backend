import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialFollows } from './social-graph.js';
import { socialStories } from './social-stories.js';
import { users } from './users.js';

export const socialStoryCloseFriends = pgTable(
  'social_story_close_friends',
  {
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    memberUserId: uuid('member_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'social_story_close_friends_pk',
      columns: [table.ownerUserId, table.memberUserId],
    }),
    foreignKey({
      name: 'social_story_close_friends_follow_fk',
      columns: [table.memberUserId, table.ownerUserId],
      foreignColumns: [
        socialFollows.followerUserId,
        socialFollows.followedUserId,
      ],
    }).onDelete('cascade'),
    index('social_story_close_friends_owner_created_idx').on(
      table.ownerUserId,
      table.createdAt,
      table.memberUserId,
    ),
    index('social_story_close_friends_member_idx').on(table.memberUserId),
    check(
      'social_story_close_friends_not_self_check',
      sql`${table.ownerUserId} <> ${table.memberUserId}`,
    ),
  ],
);

export const socialStoryReplies = pgTable(
  'social_story_replies',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    storyId: uuid('story_id')
      .notNull()
      .references(() => socialStories.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    body: varchar('body', { length: 1000 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('social_story_replies_author_story_idempotency_unique').on(
      table.authorUserId,
      table.storyId,
      table.idempotencyKey,
    ),
    index('social_story_replies_story_created_idx').on(
      table.storyId,
      table.createdAt,
      table.id,
    ),
    index('social_story_replies_author_created_idx').on(
      table.authorUserId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_story_replies_idempotency_check',
      sql`char_length(${table.idempotencyKey}) between 16 and 128`,
    ),
    check(
      'social_story_replies_body_check',
      sql`char_length(${table.body}) between 1 and 1000`,
    ),
  ],
);

export const socialStoryHighlights = pgTable(
  'social_story_highlights',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 80 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_story_highlights_owner_updated_idx').on(
      table.userId,
      table.updatedAt,
      table.id,
    ),
    check(
      'social_story_highlights_title_check',
      sql`char_length(${table.title}) between 1 and 80`,
    ),
  ],
);

export const socialStoryHighlightItems = pgTable(
  'social_story_highlight_items',
  {
    highlightId: uuid('highlight_id')
      .notNull()
      .references(() => socialStoryHighlights.id, { onDelete: 'cascade' }),
    storyId: uuid('story_id')
      .notNull()
      .references(() => socialStories.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'social_story_highlight_items_pk',
      columns: [table.highlightId, table.storyId],
    }),
    uniqueIndex('social_story_highlight_items_position_unique').on(
      table.highlightId,
      table.position,
    ),
    index('social_story_highlight_items_story_idx').on(table.storyId),
    check(
      'social_story_highlight_items_position_check',
      sql`${table.position} >= 0`,
    ),
  ],
);

export const socialStoryPushPreferences = pgTable(
  'social_story_push_preferences',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    interactionPushEnabled: boolean('interaction_push_enabled')
      .notNull()
      .default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
);

export type SocialStoryCloseFriendRow =
  typeof socialStoryCloseFriends.$inferSelect;
export type SocialStoryReplyRow = typeof socialStoryReplies.$inferSelect;
export type SocialStoryHighlightRow = typeof socialStoryHighlights.$inferSelect;
export type SocialStoryHighlightItemRow =
  typeof socialStoryHighlightItems.$inferSelect;
export type SocialStoryPushPreferenceRow =
  typeof socialStoryPushPreferences.$inferSelect;
