import { sql } from 'drizzle-orm';
import {
  check,
  char,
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
import { users } from './users.js';

export const SOCIAL_MEDIA_APPEAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type SocialMediaAppealStatus =
  (typeof SOCIAL_MEDIA_APPEAL_STATUSES)[number];

export const SOCIAL_MEDIA_APPEAL_REASON_CODES = [
  'fitness_context_misclassified',
  'progress_photo_misclassified',
  'medical_or_recovery_context',
  'personal_data_corrected',
  'other',
] as const;
export type SocialMediaAppealReasonCode =
  (typeof SOCIAL_MEDIA_APPEAL_REASON_CODES)[number];

export const socialMediaAppeals = pgTable(
  'social_media_appeals',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: char('request_hash', { length: 64 }).notNull(),
    reasonCode: varchar('reason_code', { length: 64 })
      .$type<SocialMediaAppealReasonCode>()
      .notNull(),
    statement: varchar('statement', { length: 500 }),
    status: varchar('status', { length: 32 })
      .$type<SocialMediaAppealStatus>()
      .notNull()
      .default('pending'),
    submittedStateVersion: integer('submitted_state_version').notNull(),
    reopenedStateVersion: integer('reopened_state_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('social_media_appeals_asset_unique').on(table.assetId),
    uniqueIndex('social_media_appeals_owner_idempotency_unique').on(
      table.ownerId,
      table.idempotencyKey,
    ),
    index('social_media_appeals_status_created_idx').on(
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'social_media_appeals_idempotency_check',
      sql`length(${table.idempotencyKey}) between 16 and 128`,
    ),
    check(
      'social_media_appeals_request_hash_check',
      sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'social_media_appeals_reason_check',
      sql`${table.reasonCode} in ('fitness_context_misclassified', 'progress_photo_misclassified', 'medical_or_recovery_context', 'personal_data_corrected', 'other')`,
    ),
    check(
      'social_media_appeals_statement_check',
      sql`${table.statement} is null or (length(${table.statement}) between 1 and 500 and ${table.statement} = btrim(${table.statement}))`,
    ),
    check(
      'social_media_appeals_other_statement_check',
      sql`${table.reasonCode} <> 'other' or ${table.statement} is not null`,
    ),
    check(
      'social_media_appeals_status_check',
      sql`${table.status} in ('pending', 'approved', 'rejected')`,
    ),
    check(
      'social_media_appeals_version_check',
      sql`${table.submittedStateVersion} >= 1 and ${table.reopenedStateVersion} = ${table.submittedStateVersion} + 1`,
    ),
    check(
      'social_media_appeals_resolution_check',
      sql`(${table.status} = 'pending' and ${table.resolvedAt} is null) or (${table.status} in ('approved', 'rejected') and ${table.resolvedAt} is not null and ${table.resolvedAt} >= ${table.createdAt})`,
    ),
  ],
);

export type SocialMediaAppealRow = typeof socialMediaAppeals.$inferSelect;
