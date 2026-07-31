import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { socialWorkoutComments } from './social-workout-comments.js';
import { socialWorkoutPosts } from './social-workout-posts.js';
import { users } from './users.js';

export const SOCIAL_REPORT_TARGET_TYPES = [
  'profile',
  'workout_post',
  'workout_comment',
] as const;

export const SOCIAL_REPORT_REASON_CODES = [
  'spam',
  'harassment',
  'hate_speech',
  'violence',
  'sexual_content',
  'self_harm',
  'privacy',
  'impersonation',
  'other',
] as const;

export const SOCIAL_REPORT_STATUSES = [
  'received',
  'reviewing',
  'actioned',
  'dismissed',
] as const;

export type SocialReportTargetType =
  (typeof SOCIAL_REPORT_TARGET_TYPES)[number];
export type SocialReportReasonCode =
  (typeof SOCIAL_REPORT_REASON_CODES)[number];
export type SocialReportStatus = (typeof SOCIAL_REPORT_STATUSES)[number];

export const socialReports = pgTable(
  'social_reports',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    reporterUserId: uuid('reporter_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: varchar('target_type', { length: 32 })
      .$type<SocialReportTargetType>()
      .notNull(),
    targetUserId: uuid('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    postId: uuid('post_id').references(() => socialWorkoutPosts.id, {
      onDelete: 'cascade',
    }),
    commentId: uuid('comment_id').references(() => socialWorkoutComments.id, {
      onDelete: 'cascade',
    }),
    reason: varchar('reason', { length: 32 })
      .$type<SocialReportReasonCode>()
      .notNull(),
    status: varchar('status', { length: 32 })
      .$type<SocialReportStatus>()
      .notNull()
      .default('received'),
    dedupeKey: varchar('dedupe_key', { length: 192 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('social_reports_reporter_dedupe_unique').on(
      table.reporterUserId,
      table.dedupeKey,
    ),
    index('social_reports_target_user_idx').on(
      table.targetUserId,
      table.createdAt,
    ),
    index('social_reports_post_idx').on(table.postId),
    index('social_reports_comment_idx').on(table.commentId),
    index('social_reports_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    check(
      'social_reports_not_self_check',
      sql`${table.reporterUserId} <> ${table.targetUserId}`,
    ),
    check(
      'social_reports_target_type_check',
      sql`${table.targetType} in ('profile', 'workout_post', 'workout_comment')`,
    ),
    check(
      'social_reports_reason_check',
      sql`${table.reason} in ('spam', 'harassment', 'hate_speech', 'violence', 'sexual_content', 'self_harm', 'privacy', 'impersonation', 'other')`,
    ),
    check(
      'social_reports_status_check',
      sql`${table.status} in ('received', 'reviewing', 'actioned', 'dismissed')`,
    ),
    check(
      'social_reports_target_shape_check',
      sql`(
        (${table.targetType} = 'profile' and ${table.postId} is null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_post' and ${table.postId} is not null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_comment' and ${table.postId} is not null and ${table.commentId} is not null)
      )`,
    ),
  ],
);

export type SocialReportRow = typeof socialReports.$inferSelect;
