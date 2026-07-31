import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';

export const socialFollows = pgTable(
  'social_follows',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    followerUserId: uuid('follower_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followedUserId: uuid('followed_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_follows_pair_unique').on(
      table.followerUserId,
      table.followedUserId,
    ),
    index('social_follows_follower_idx').on(table.followerUserId),
    index('social_follows_followed_idx').on(table.followedUserId),
    check(
      'social_follows_not_self_check',
      sql`${table.followerUserId} <> ${table.followedUserId}`,
    ),
  ],
);

export const socialFollowRequests = pgTable(
  'social_follow_requests',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    requesterUserId: uuid('requester_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetUserId: uuid('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_follow_requests_pair_unique').on(
      table.requesterUserId,
      table.targetUserId,
    ),
    index('social_follow_requests_requester_idx').on(table.requesterUserId),
    index('social_follow_requests_target_idx').on(table.targetUserId),
    check(
      'social_follow_requests_not_self_check',
      sql`${table.requesterUserId} <> ${table.targetUserId}`,
    ),
  ],
);

export const socialBlocks = pgTable(
  'social_blocks',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    blockerUserId: uuid('blocker_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedUserId: uuid('blocked_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_blocks_pair_unique').on(
      table.blockerUserId,
      table.blockedUserId,
    ),
    index('social_blocks_blocker_idx').on(table.blockerUserId),
    index('social_blocks_blocked_idx').on(table.blockedUserId),
    check(
      'social_blocks_not_self_check',
      sql`${table.blockerUserId} <> ${table.blockedUserId}`,
    ),
  ],
);

export type SocialFollowRow = typeof socialFollows.$inferSelect;
export type SocialFollowRequestRow = typeof socialFollowRequests.$inferSelect;
export type SocialBlockRow = typeof socialBlocks.$inferSelect;
