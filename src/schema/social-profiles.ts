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
import { socialMediaAssets } from './social-media-assets.js';
import { users } from './users.js';

export const SOCIAL_PROFILE_VISIBILITIES = ['public', 'private'] as const;
export type SocialProfileVisibility =
  (typeof SOCIAL_PROFILE_VISIBILITIES)[number];

export const socialProfiles = pgTable(
  'social_profiles',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    username: varchar('username', { length: 30 }).notNull(),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    bio: varchar('bio', { length: 280 }),
    avatarUrl: text('avatar_url'),
    avatarMediaAssetId: uuid('avatar_media_asset_id').references(
      () => socialMediaAssets.id,
      { onDelete: 'set null' },
    ),
    visibility: varchar('visibility', { length: 16 })
      .$type<SocialProfileVisibility>()
      .notNull()
      .default('public'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_profiles_user_unique').on(table.userId),
    uniqueIndex('social_profiles_username_unique').on(table.username),
    uniqueIndex('social_profiles_avatar_media_asset_unique')
      .on(table.avatarMediaAssetId)
      .where(sql`${table.avatarMediaAssetId} is not null`),
    index('social_profiles_visibility_idx').on(table.visibility),
    check(
      'social_profiles_username_format_check',
      sql`${table.username} ~ '^[a-z0-9_]{3,30}$'`,
    ),
    check(
      'social_profiles_visibility_check',
      sql`${table.visibility} in ('public', 'private')`,
    ),
  ],
);

export type SocialProfileRow = typeof socialProfiles.$inferSelect;
export type NewSocialProfileRow = typeof socialProfiles.$inferInsert;
