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
import { socialWorkoutComments } from './social-workout-comments.js';
import { socialWorkoutPosts } from './social-workout-posts.js';
import { users } from './users.js';

export const SOCIAL_NOTIFICATION_TYPES = [
  'follow_request',
  'follow_accepted',
  'workout_reaction',
  'workout_comment',
  'story_like',
  'story_reaction',
  'story_reply',
] as const;

export type SocialNotificationType = (typeof SOCIAL_NOTIFICATION_TYPES)[number];

export const socialNotifications = pgTable(
  'social_notifications',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 })
      .$type<SocialNotificationType>()
      .notNull(),
    postId: uuid('post_id').references(() => socialWorkoutPosts.id, {
      onDelete: 'cascade',
    }),
    commentId: uuid('comment_id').references(() => socialWorkoutComments.id, {
      onDelete: 'cascade',
    }),
    storyId: uuid('story_id').references(() => socialStories.id, {
      onDelete: 'cascade',
    }),
    dedupeKey: varchar('dedupe_key', { length: 160 }).notNull(),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_notifications_user_dedupe_unique').on(
      table.userId,
      table.dedupeKey,
    ),
    index('social_notifications_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('social_notifications_user_read_idx').on(table.userId, table.readAt),
    index('social_notifications_actor_idx').on(table.actorUserId),
    index('social_notifications_story_idx').on(table.storyId),
    check(
      'social_notifications_not_self_check',
      sql`${table.userId} <> ${table.actorUserId}`,
    ),
    check(
      'social_notifications_type_check',
      sql`${table.type} in ('follow_request', 'follow_accepted', 'workout_reaction', 'workout_comment', 'story_like', 'story_reaction', 'story_reply')`,
    ),
    check(
      'social_notifications_target_shape_check',
      sql`(
        (${table.type} in ('follow_request', 'follow_accepted') and ${table.postId} is null and ${table.commentId} is null and ${table.storyId} is null)
        or (${table.type} = 'workout_reaction' and ${table.postId} is not null and ${table.commentId} is null and ${table.storyId} is null)
        or (${table.type} = 'workout_comment' and ${table.postId} is not null and ${table.commentId} is not null and ${table.storyId} is null)
        or (${table.type} in ('story_like', 'story_reaction', 'story_reply') and ${table.postId} is null and ${table.commentId} is null and ${table.storyId} is not null)
      )`,
    ),
  ],
);

export type SocialNotificationRow = typeof socialNotifications.$inferSelect;
