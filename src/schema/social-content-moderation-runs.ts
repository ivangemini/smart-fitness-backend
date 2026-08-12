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
  ModerationCategorySignal,
  ModerationDecision,
  ModerationFailureCode,
  ModerationReasonCode,
  ModerationTerminalState,
  TextModerationSurface,
} from '../modules/content-moderation/contracts.js';
import { createUuid } from './common.js';
import { users } from './users.js';

export const socialContentModerationRuns = pgTable(
  'social_content_moderation_runs',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    surface: varchar('surface', { length: 40 })
      .$type<TextModerationSurface>()
      .notNull(),
    submissionKey: varchar('submission_key', { length: 192 }).notNull(),
    contentHash: varchar('content_hash', { length: 64 }).notNull(),
    schemaVersion: integer('schema_version').notNull(),
    policyVersion: varchar('policy_version', { length: 64 }).notNull(),
    providerIdentifier: varchar('provider_identifier', { length: 80 }),
    modelIdentifier: varchar('model_identifier', { length: 160 }),
    categoryResults: jsonb('category_results')
      .$type<ModerationCategorySignal[]>()
      .notNull()
      .default([]),
    decision: varchar('decision', { length: 32 })
      .$type<ModerationDecision>()
      .notNull(),
    reasonCodes: jsonb('reason_codes')
      .$type<ModerationReasonCode[]>()
      .notNull()
      .default([]),
    attempts: integer('attempts').notNull(),
    latencyMs: integer('latency_ms').notNull(),
    terminalState: varchar('terminal_state', { length: 32 })
      .$type<ModerationTerminalState>()
      .notNull(),
    failureCode: varchar('failure_code', {
      length: 64,
    }).$type<ModerationFailureCode | null>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_content_moderation_runs_submission_unique').on(
      table.userId,
      table.surface,
      table.submissionKey,
    ),
    index('social_content_moderation_runs_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('social_content_moderation_runs_hash_idx').on(
      table.userId,
      table.contentHash,
    ),
    check(
      'social_content_moderation_runs_surface_check',
      sql`${table.surface} in ('workout_caption', 'workout_comment', 'story_caption', 'story_overlay_text', 'story_reply', 'profile_username', 'profile_display_name', 'profile_bio', 'media_ocr')`,
    ),
    check(
      'social_content_moderation_runs_hash_check',
      sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'social_content_moderation_runs_versions_check',
      sql`${table.schemaVersion} = 1 and char_length(${table.policyVersion}) between 1 and 64`,
    ),
    check(
      'social_content_moderation_runs_decision_check',
      sql`${table.decision} in ('allow', 'review_required', 'reject')`,
    ),
    check(
      'social_content_moderation_runs_attempts_check',
      sql`${table.attempts} between 0 and 3`,
    ),
    check(
      'social_content_moderation_runs_latency_check',
      sql`${table.latencyMs} between 0 and 120000`,
    ),
    check(
      'social_content_moderation_runs_terminal_check',
      sql`${table.terminalState} in ('completed', 'unavailable', 'timeout', 'retryable_failure', 'invalid_result', 'failed')`,
    ),
    check(
      'social_content_moderation_runs_failure_check',
      sql`${table.failureCode} is null or ${table.failureCode} in ('provider_unavailable', 'provider_timeout', 'provider_retry_exhausted', 'provider_invalid_result', 'provider_non_retryable_failure')`,
    ),
    check(
      'social_content_moderation_runs_finished_check',
      sql`${table.finishedAt} >= ${table.createdAt}`,
    ),
  ],
);

export type SocialContentModerationRunRow =
  typeof socialContentModerationRuns.$inferSelect;
export type NewSocialContentModerationRunRow =
  typeof socialContentModerationRuns.$inferInsert;
