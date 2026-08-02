import { sql } from 'drizzle-orm';
import {
  check,
  char,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialMediaAssets } from './social-media-assets.js';

export const socialMediaReviewEvidenceExports = pgTable(
  'social_media_review_evidence_exports',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    operatorId: varchar('operator_id', { length: 80 }).notNull(),
    stateVersion: integer('state_version').notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    contentLength: integer('content_length').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_media_review_evidence_exports_asset_created_idx').on(
      table.assetId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_media_review_evidence_exports_operator_check',
      sql`${table.operatorId} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'`,
    ),
    check(
      'social_media_review_evidence_exports_state_version_check',
      sql`${table.stateVersion} >= 1`,
    ),
    check(
      'social_media_review_evidence_exports_sha256_check',
      sql`${table.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'social_media_review_evidence_exports_content_length_check',
      sql`${table.contentLength} between 1 and 8388608`,
    ),
  ],
);

export type SocialMediaReviewEvidenceExportRow =
  typeof socialMediaReviewEvidenceExports.$inferSelect;
