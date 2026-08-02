import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import {
  socialReports,
  type SocialReportStatus,
} from './social-reports.js';

export const SOCIAL_MODERATION_ACTIONS = [
  'claim',
  'resolve_actioned',
  'resolve_dismissed',
  'reopen',
] as const;

export const SOCIAL_MODERATION_REASON_CODES = [
  'triage',
  'policy_violation',
  'no_violation',
  'duplicate',
  'insufficient_evidence',
  'reopened',
  'other',
] as const;

export type SocialModerationAction =
  (typeof SOCIAL_MODERATION_ACTIONS)[number];
export type SocialModerationReasonCode =
  (typeof SOCIAL_MODERATION_REASON_CODES)[number];

export const socialModerationActions = pgTable(
  'social_moderation_actions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    reportId: uuid('report_id')
      .notNull()
      .references(() => socialReports.id, { onDelete: 'cascade' }),
    operatorId: varchar('operator_id', { length: 80 }).notNull(),
    action: varchar('action', { length: 32 })
      .$type<SocialModerationAction>()
      .notNull(),
    fromStatus: varchar('from_status', { length: 32 })
      .$type<SocialReportStatus>()
      .notNull(),
    toStatus: varchar('to_status', { length: 32 })
      .$type<SocialReportStatus>()
      .notNull(),
    reasonCode: varchar('reason_code', { length: 32 })
      .$type<SocialModerationReasonCode>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_moderation_actions_report_created_idx').on(
      table.reportId,
      table.createdAt,
      table.id,
    ),
    index('social_moderation_actions_operator_created_idx').on(
      table.operatorId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_moderation_actions_operator_check',
      sql`${table.operatorId} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'`,
    ),
    check(
      'social_moderation_actions_action_check',
      sql`${table.action} in ('claim', 'resolve_actioned', 'resolve_dismissed', 'reopen')`,
    ),
    check(
      'social_moderation_actions_from_status_check',
      sql`${table.fromStatus} in ('received', 'reviewing', 'actioned', 'dismissed')`,
    ),
    check(
      'social_moderation_actions_to_status_check',
      sql`${table.toStatus} in ('received', 'reviewing', 'actioned', 'dismissed')`,
    ),
    check(
      'social_moderation_actions_transition_check',
      sql`${table.fromStatus} <> ${table.toStatus}`,
    ),
    check(
      'social_moderation_actions_reason_check',
      sql`${table.reasonCode} in ('triage', 'policy_violation', 'no_violation', 'duplicate', 'insufficient_evidence', 'reopened', 'other')`,
    ),
  ],
);

export type SocialModerationActionRow =
  typeof socialModerationActions.$inferSelect;
