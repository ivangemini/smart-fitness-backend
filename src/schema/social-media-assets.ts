import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type {
  SocialMediaAssetType,
  SocialMediaPublicDescriptor,
  SocialMediaState,
  SocialMediaStateReasonCode,
} from '../modules/social-media/contracts.js';
import { createUuid } from './common.js';
import { users } from './users.js';

export const socialMediaAssets = pgTable(
  'social_media_assets',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assetType: varchar('asset_type', { length: 32 })
      .$type<SocialMediaAssetType>()
      .notNull(),
    state: varchar('state', { length: 32 })
      .$type<SocialMediaState>()
      .notNull()
      .default('upload_pending'),
    lifecycleVersion: integer('lifecycle_version').notNull().default(1),
    stateVersion: integer('state_version').notNull().default(1),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    stateReasonCode: varchar('state_reason_code', { length: 64 }).$type<
      SocialMediaStateReasonCode | null
    >(),
    processingToken: uuid('processing_token'),
    processingLeaseExpiresAt: timestamp('processing_lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    publicDescriptor: jsonb('public_descriptor').$type<
      SocialMediaPublicDescriptor | null
    >(),
    retentionUntil: timestamp('retention_until', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    lastTransitionAt: timestamp('last_transition_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    quarantinedAt: timestamp('quarantined_at', {
      withTimezone: true,
      mode: 'date',
    }),
    processingStartedAt: timestamp('processing_started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    reviewRequiredAt: timestamp('review_required_at', {
      withTimezone: true,
      mode: 'date',
    }),
    approvedAt: timestamp('approved_at', {
      withTimezone: true,
      mode: 'date',
    }),
    rejectedAt: timestamp('rejected_at', {
      withTimezone: true,
      mode: 'date',
    }),
    failedAt: timestamp('failed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    deletedAt: timestamp('deleted_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('social_media_assets_owner_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    index('social_media_assets_owner_state_updated_idx').on(
      table.userId,
      table.state,
      table.updatedAt,
      table.id,
    ),
    index('social_media_assets_processing_lease_idx').on(
      table.state,
      table.processingLeaseExpiresAt,
      table.id,
    ),
    index('social_media_assets_retention_idx').on(
      table.state,
      table.retentionUntil,
      table.id,
    ),
    check(
      'social_media_assets_type_check',
      sql`${table.assetType} in ('avatar', 'workout_post_image')`,
    ),
    check(
      'social_media_assets_state_check',
      sql`${table.state} in ('upload_pending', 'quarantined', 'processing', 'review_required', 'approved', 'rejected', 'failed', 'deleted')`,
    ),
    check(
      'social_media_assets_version_check',
      sql`${table.lifecycleVersion} = 1 and ${table.stateVersion} >= 1`,
    ),
    check(
      'social_media_assets_idempotency_check',
      sql`char_length(${table.idempotencyKey}) between 16 and 128`,
    ),
    check(
      'social_media_assets_request_hash_check',
      sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'social_media_assets_reason_check',
      sql`(
        ${table.state} in ('review_required', 'rejected', 'failed', 'deleted')
        and ${table.stateReasonCode} is not null
      ) or (
        ${table.state} not in ('review_required', 'rejected', 'failed', 'deleted')
        and ${table.stateReasonCode} is null
      )`,
    ),
    check(
      'social_media_assets_processing_check',
      sql`(
        ${table.state} = 'processing'
        and ${table.processingToken} is not null
        and ${table.processingLeaseExpiresAt} is not null
        and ${table.processingLeaseExpiresAt} > ${table.lastTransitionAt}
      ) or (
        ${table.state} <> 'processing'
        and ${table.processingToken} is null
        and ${table.processingLeaseExpiresAt} is null
      )`,
    ),
    check(
      'social_media_assets_descriptor_check',
      sql`(
        ${table.state} = 'approved'
        and ${table.publicDescriptor} is not null
        and jsonb_typeof(${table.publicDescriptor}) = 'object'
      ) or (
        ${table.state} <> 'approved'
        and ${table.publicDescriptor} is null
      )`,
    ),
    check(
      'social_media_assets_retention_check',
      sql`${table.retentionUntil} is null or ${table.retentionUntil} >= ${table.createdAt}`,
    ),
    check(
      'social_media_assets_timestamp_order_check',
      sql`${table.updatedAt} >= ${table.createdAt} and ${table.lastTransitionAt} >= ${table.createdAt}`,
    ),
  ],
);

export type SocialMediaAssetRow = typeof socialMediaAssets.$inferSelect;
export type NewSocialMediaAssetRow = typeof socialMediaAssets.$inferInsert;
