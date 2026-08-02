import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { SocialMediaState } from '../modules/social-media/contracts.js';
import { createUuid } from './common.js';
import { socialMediaAssets } from './social-media-assets.js';

export const SOCIAL_MEDIA_REVIEW_ACTIONS = ['approve', 'reject'] as const;
export type SocialMediaReviewAction =
  (typeof SOCIAL_MEDIA_REVIEW_ACTIONS)[number];

export const SOCIAL_MEDIA_REVIEW_REASON_CODES = [
  'fitness_context_allowed',
  'no_policy_violation',
  'policy_violation_confirmed',
  'possible_minor_safety',
  'personal_data_exposure',
  'other_policy_violation',
] as const;
export type SocialMediaReviewReasonCode =
  (typeof SOCIAL_MEDIA_REVIEW_REASON_CODES)[number];

export const socialMediaReviewActions = pgTable(
  'social_media_review_actions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => socialMediaAssets.id, { onDelete: 'cascade' }),
    operatorId: varchar('operator_id', { length: 80 }).notNull(),
    action: varchar('action', { length: 32 })
      .$type<SocialMediaReviewAction>()
      .notNull(),
    reasonCode: varchar('reason_code', { length: 64 })
      .$type<SocialMediaReviewReasonCode>()
      .notNull(),
    fromState: varchar('from_state', { length: 32 })
      .$type<SocialMediaState>()
      .notNull(),
    toState: varchar('to_state', { length: 32 })
      .$type<SocialMediaState>()
      .notNull(),
    fromStateVersion: integer('from_state_version').notNull(),
    toStateVersion: integer('to_state_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_media_review_actions_asset_created_idx').on(
      table.assetId,
      table.createdAt,
      table.id,
    ),
    index('social_media_review_actions_operator_created_idx').on(
      table.operatorId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_media_review_actions_operator_check',
      sql`${table.operatorId} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'`,
    ),
    check(
      'social_media_review_actions_action_check',
      sql`${table.action} in ('approve', 'reject')`,
    ),
    check(
      'social_media_review_actions_reason_check',
      sql`${table.reasonCode} in ('fitness_context_allowed', 'no_policy_violation', 'policy_violation_confirmed', 'possible_minor_safety', 'personal_data_exposure', 'other_policy_violation')`,
    ),
    check(
      'social_media_review_actions_transition_check',
      sql`${table.fromState} = 'review_required' and ((${table.action} = 'approve' and ${table.toState} = 'quarantined') or (${table.action} = 'reject' and ${table.toState} = 'rejected'))`,
    ),
    check(
      'social_media_review_actions_version_check',
      sql`${table.fromStateVersion} >= 1 and ${table.toStateVersion} = ${table.fromStateVersion} + 1`,
    ),
  ],
);

export type SocialMediaReviewActionRow =
  typeof socialMediaReviewActions.$inferSelect;
