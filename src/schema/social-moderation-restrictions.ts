import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialReports } from './social-reports.js';
import { users } from './users.js';

export const SOCIAL_MODERATION_RESTRICTION_TARGET_TYPES = [
  'profile',
  'workout_post',
  'workout_comment',
] as const;
export const SOCIAL_MODERATION_HIDE_REASONS = [
  'policy_violation',
  'urgent_safety',
  'other',
] as const;
export const SOCIAL_MODERATION_RESTORE_REASONS = [
  'manual_restore',
  'appeal_accepted',
  'other',
] as const;
export const SOCIAL_MODERATION_RESTRICTION_ACTIONS = [
  'hide',
  'restore',
] as const;

export type SocialModerationRestrictionTargetType =
  (typeof SOCIAL_MODERATION_RESTRICTION_TARGET_TYPES)[number];
export type SocialModerationHideReason =
  (typeof SOCIAL_MODERATION_HIDE_REASONS)[number];
export type SocialModerationRestoreReason =
  (typeof SOCIAL_MODERATION_RESTORE_REASONS)[number];
export type SocialModerationRestrictionAction =
  (typeof SOCIAL_MODERATION_RESTRICTION_ACTIONS)[number];
export type SocialModerationRestrictionReason =
  SocialModerationHideReason | SocialModerationRestoreReason;

export const socialModerationRestrictions = pgTable(
  'social_moderation_restrictions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    targetType: varchar('target_type', { length: 32 })
      .$type<SocialModerationRestrictionTargetType>()
      .notNull(),
    targetUserId: uuid('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    postId: uuid('post_id'),
    commentId: uuid('comment_id'),
    sourceReportId: uuid('source_report_id').references(
      () => socialReports.id,
      {
        onDelete: 'set null',
      },
    ),
    targetKey: varchar('target_key', { length: 192 }).notNull(),
    active: boolean('active').notNull().default(true),
    hiddenBy: varchar('hidden_by', { length: 80 }).notNull(),
    hiddenReason: varchar('hidden_reason', { length: 32 })
      .$type<SocialModerationHideReason>()
      .notNull(),
    hiddenAt: timestamp('hidden_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    restoredBy: varchar('restored_by', { length: 80 }),
    restoreReason: varchar('restore_reason', {
      length: 32,
    }).$type<SocialModerationRestoreReason | null>(),
    restoredAt: timestamp('restored_at', {
      withTimezone: true,
      mode: 'date',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_moderation_restrictions_target_key_unique').on(
      table.targetKey,
    ),
    index('social_moderation_restrictions_active_user_idx').on(
      table.active,
      table.targetUserId,
    ),
    index('social_moderation_restrictions_active_post_idx').on(
      table.active,
      table.postId,
    ),
    index('social_moderation_restrictions_active_comment_idx').on(
      table.active,
      table.commentId,
    ),
    check(
      'social_moderation_restrictions_target_type_check',
      sql`${table.targetType} in ('profile', 'workout_post', 'workout_comment')`,
    ),
    check(
      'social_moderation_restrictions_target_shape_check',
      sql`(
        (${table.targetType} = 'profile' and ${table.postId} is null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_post' and ${table.postId} is not null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_comment' and ${table.postId} is not null and ${table.commentId} is not null)
      )`,
    ),
    check(
      'social_moderation_restrictions_operator_check',
      sql`${table.hiddenBy} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'
        and (${table.restoredBy} is null or ${table.restoredBy} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$')`,
    ),
    check(
      'social_moderation_restrictions_hidden_reason_check',
      sql`${table.hiddenReason} in ('policy_violation', 'urgent_safety', 'other')`,
    ),
    check(
      'social_moderation_restrictions_restore_reason_check',
      sql`${table.restoreReason} is null or ${table.restoreReason} in ('manual_restore', 'appeal_accepted', 'other')`,
    ),
    check(
      'social_moderation_restrictions_target_key_check',
      sql`char_length(btrim(${table.targetKey})) between 1 and 192`,
    ),
    check(
      'social_moderation_restrictions_state_check',
      sql`(
        (${table.active} and ${table.restoredBy} is null and ${table.restoreReason} is null and ${table.restoredAt} is null)
        or (
          not ${table.active}
          and ${table.restoredBy} is not null
          and ${table.restoreReason} is not null
          and ${table.restoredAt} is not null
        )
      )`,
    ),
  ],
);

export const socialModerationRestrictionActions = pgTable(
  'social_moderation_restriction_actions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    restrictionId: uuid('restriction_id')
      .notNull()
      .references(() => socialModerationRestrictions.id, {
        onDelete: 'cascade',
      }),
    sourceReportId: uuid('source_report_id').references(
      () => socialReports.id,
      {
        onDelete: 'set null',
      },
    ),
    operatorId: varchar('operator_id', { length: 80 }).notNull(),
    action: varchar('action', { length: 32 })
      .$type<SocialModerationRestrictionAction>()
      .notNull(),
    reasonCode: varchar('reason_code', { length: 32 })
      .$type<SocialModerationRestrictionReason>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('social_moderation_restriction_actions_restriction_created_idx').on(
      table.restrictionId,
      table.createdAt,
      table.id,
    ),
    index('social_moderation_restriction_actions_operator_created_idx').on(
      table.operatorId,
      table.createdAt,
      table.id,
    ),
    check(
      'social_moderation_restriction_actions_operator_check',
      sql`${table.operatorId} ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'`,
    ),
    check(
      'social_moderation_restriction_actions_action_check',
      sql`${table.action} in ('hide', 'restore')`,
    ),
    check(
      'social_moderation_restriction_actions_reason_check',
      sql`${table.reasonCode} in ('policy_violation', 'urgent_safety', 'manual_restore', 'appeal_accepted', 'other')`,
    ),
  ],
);

export type SocialModerationRestrictionRow =
  typeof socialModerationRestrictions.$inferSelect;
