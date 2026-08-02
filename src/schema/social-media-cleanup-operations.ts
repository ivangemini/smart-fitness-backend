import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialMediaAssets } from './social-media-assets.js';

export const SOCIAL_MEDIA_CLEANUP_TARGETS = [
  'private_origins',
  'delivery_derivatives',
  'metadata_tombstone',
] as const;
export type SocialMediaCleanupTarget =
  (typeof SOCIAL_MEDIA_CLEANUP_TARGETS)[number];

export const SOCIAL_MEDIA_CLEANUP_STATUSES = [
  'pending',
  'claimed',
  'completed',
] as const;
export type SocialMediaCleanupStatus =
  (typeof SOCIAL_MEDIA_CLEANUP_STATUSES)[number];

export const SOCIAL_MEDIA_CLEANUP_EVENT_TYPES = [
  'claimed',
  'recovered',
  'completed',
  'failed',
  'blocked_by_legal_hold',
  'stale_state',
] as const;
export type SocialMediaCleanupEventType =
  (typeof SOCIAL_MEDIA_CLEANUP_EVENT_TYPES)[number];

export const socialMediaCleanupOperations = pgTable(
  'social_media_cleanup_operations',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    target: varchar('target', { length: 32 })
      .$type<SocialMediaCleanupTarget>()
      .notNull(),
    status: varchar('status', { length: 16 })
      .$type<SocialMediaCleanupStatus>()
      .notNull()
      .default('pending'),
    dueAt: timestamp('due_at', { withTimezone: true, mode: 'date' }).notNull(),
    expectedStateVersion: integer('expected_state_version').notNull(),
    claimToken: uuid('claim_token'),
    claimLeaseExpiresAt: timestamp('claim_lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastErrorCode: varchar('last_error_code', { length: 80 }),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_media_cleanup_operations_asset_target_unique').on(
      table.assetId,
      table.target,
    ),
    index('social_media_cleanup_operations_due_idx').on(
      table.status,
      table.dueAt,
      table.id,
    ),
    index('social_media_cleanup_operations_lease_idx').on(
      table.status,
      table.claimLeaseExpiresAt,
      table.id,
    ),
    check(
      'social_media_cleanup_operations_target_check',
      sql`${table.target} in ('private_origins', 'delivery_derivatives', 'metadata_tombstone')`,
    ),
    check(
      'social_media_cleanup_operations_status_check',
      sql`${table.status} in ('pending', 'claimed', 'completed')`,
    ),
    check(
      'social_media_cleanup_operations_state_version_check',
      sql`${table.expectedStateVersion} >= 1`,
    ),
    check(
      'social_media_cleanup_operations_claim_check',
      sql`(
        ${table.status} = 'claimed'
        and ${table.claimToken} is not null
        and ${table.claimLeaseExpiresAt} is not null
        and ${table.completedAt} is null
      ) or (
        ${table.status} = 'pending'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.completedAt} is null
      ) or (
        ${table.status} = 'completed'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.completedAt} is not null
      )`,
    ),
    check(
      'social_media_cleanup_operations_attempt_check',
      sql`${table.attemptCount} between 0 and 100`,
    ),
    check(
      'social_media_cleanup_operations_error_check',
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^[A-Z0-9_]{3,80}$'`,
    ),
  ],
);

export const socialMediaLegalHolds = pgTable(
  'social_media_legal_holds',
  {
    assetId: uuid('asset_id')
      .primaryKey()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    reasonCode: varchar('reason_code', { length: 64 }).notNull(),
    holdUntil: timestamp('hold_until', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_media_legal_holds_expiry_idx').on(
      table.holdUntil,
      table.assetId,
    ),
    check(
      'social_media_legal_holds_reason_check',
      sql`${table.reasonCode} ~ '^[a-z0-9_]{3,64}$'`,
    ),
    check(
      'social_media_legal_holds_window_check',
      sql`${table.holdUntil} > ${table.createdAt}`,
    ),
  ],
);

export const socialMediaCleanupEvents = pgTable(
  'social_media_cleanup_events',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    operationId: uuid('operation_id').notNull(),
    assetId: uuid('asset_id').notNull(),
    target: varchar('target', { length: 32 })
      .$type<SocialMediaCleanupTarget>()
      .notNull(),
    eventType: varchar('event_type', { length: 32 })
      .$type<SocialMediaCleanupEventType>()
      .notNull(),
    stateVersion: integer('state_version').notNull(),
    attemptCount: integer('attempt_count').notNull(),
    errorCode: varchar('error_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_media_cleanup_events_asset_created_idx').on(
      table.assetId,
      table.createdAt,
      table.id,
    ),
    index('social_media_cleanup_events_operation_created_idx').on(
      table.operationId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_media_cleanup_events_target_check',
      sql`${table.target} in ('private_origins', 'delivery_derivatives', 'metadata_tombstone')`,
    ),
    check(
      'social_media_cleanup_events_type_check',
      sql`${table.eventType} in ('claimed', 'recovered', 'completed', 'failed', 'blocked_by_legal_hold', 'stale_state')`,
    ),
    check(
      'social_media_cleanup_events_version_check',
      sql`${table.stateVersion} >= 1 and ${table.attemptCount} between 0 and 100`,
    ),
    check(
      'social_media_cleanup_events_error_check',
      sql`${table.errorCode} is null or ${table.errorCode} ~ '^[A-Z0-9_]{3,80}$'`,
    ),
  ],
);

export type SocialMediaCleanupOperationRow =
  typeof socialMediaCleanupOperations.$inferSelect;
export type SocialMediaLegalHoldRow = typeof socialMediaLegalHolds.$inferSelect;
export type SocialMediaCleanupEventRow =
  typeof socialMediaCleanupEvents.$inferSelect;
