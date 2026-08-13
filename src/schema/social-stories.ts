import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialMediaAssets } from './social-media-assets.js';
import { users } from './users.js';

export const SOCIAL_STORY_OVERLAY_PLACEMENTS = [
  'top',
  'center',
  'bottom',
] as const;
export type SocialStoryOverlayPlacement =
  (typeof SOCIAL_STORY_OVERLAY_PLACEMENTS)[number];

export const SOCIAL_STORY_AUDIENCES = ['following', 'close_friends'] as const;
export type SocialStoryAudience = (typeof SOCIAL_STORY_AUDIENCES)[number];

export const socialStories = pgTable(
  'social_stories',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mediaAssetId: uuid('media_asset_id')
      .notNull()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    caption: varchar('caption', { length: 1000 }),
    overlayText: varchar('overlay_text', { length: 280 }),
    overlayPlacement: varchar('overlay_placement', {
      length: 16,
    }).$type<SocialStoryOverlayPlacement>(),
    audience: varchar('audience', { length: 24 })
      .$type<SocialStoryAudience>()
      .notNull()
      .default('following'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('social_stories_owner_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    uniqueIndex('social_stories_media_asset_unique').on(table.mediaAssetId),
    index('social_stories_owner_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('social_stories_active_expiry_idx').on(
      table.expiresAt,
      table.createdAt,
      table.id,
    ),
    index('social_stories_owner_archive_idx').on(
      table.userId,
      table.archivedAt,
      table.id,
    ),
    check(
      'social_stories_idempotency_check',
      sql`char_length(${table.idempotencyKey}) between 16 and 128`,
    ),
    check(
      'social_stories_caption_check',
      sql`${table.caption} is null or char_length(${table.caption}) between 1 and 1000`,
    ),
    check(
      'social_stories_overlay_pair_check',
      sql`(${table.overlayText} is null and ${table.overlayPlacement} is null) or (${table.overlayText} is not null and ${table.overlayPlacement} is not null)`,
    ),
    check(
      'social_stories_overlay_text_check',
      sql`${table.overlayText} is null or char_length(${table.overlayText}) between 1 and 280`,
    ),
    check(
      'social_stories_overlay_placement_check',
      sql`${table.overlayPlacement} is null or ${table.overlayPlacement} in ('top', 'center', 'bottom')`,
    ),
    check(
      'social_stories_audience_check',
      sql`${table.audience} in ('following', 'close_friends')`,
    ),
    check(
      'social_stories_expiry_check',
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
    check(
      'social_stories_archive_check',
      sql`${table.archivedAt} is null or ${table.archivedAt} >= ${table.expiresAt}`,
    ),
  ],
);

export const socialStoryViews = pgTable(
  'social_story_views',
  {
    storyId: uuid('story_id')
      .notNull()
      .references(() => socialStories.id, { onDelete: 'cascade' }),
    viewerUserId: uuid('viewer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    viewedAt: timestamp('viewed_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'social_story_views_story_viewer_pk',
      columns: [table.storyId, table.viewerUserId],
    }),
    index('social_story_views_viewer_viewed_idx').on(
      table.viewerUserId,
      table.viewedAt,
      table.storyId,
    ),
  ],
);

export type SocialStoryRow = typeof socialStories.$inferSelect;
export type NewSocialStoryRow = typeof socialStories.$inferInsert;
export type SocialStoryViewRow = typeof socialStoryViews.$inferSelect;
