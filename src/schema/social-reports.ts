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

import { createUuid } from './common.js';
import type { SocialProfileVisibility } from './social-profiles.js';
import type { SocialWorkoutPostSnapshotV1 } from './social-workout-posts.js';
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

export const SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION = 1 as const;

export type SocialReportTargetType =
  (typeof SOCIAL_REPORT_TARGET_TYPES)[number];
export type SocialReportReasonCode =
  (typeof SOCIAL_REPORT_REASON_CODES)[number];
export type SocialReportStatus = (typeof SOCIAL_REPORT_STATUSES)[number];

export type SocialReportEvidenceAuthorV1 = {
  username: string;
  displayName: string;
};

export type SocialReportProfileTargetSnapshotV1 = {
  schemaVersion: typeof SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION;
  targetType: 'profile';
  profile: SocialReportEvidenceAuthorV1 & {
    bio: string | null;
    avatarUrl: string | null;
    visibility: SocialProfileVisibility;
    createdAt: string;
    updatedAt: string;
  };
};

export type SocialReportWorkoutPostTargetSnapshotV1 = {
  schemaVersion: typeof SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION;
  targetType: 'workout_post';
  post: {
    author: SocialReportEvidenceAuthorV1;
    caption: string | null;
    workout: SocialWorkoutPostSnapshotV1;
    createdAt: string;
  };
};

export type SocialReportWorkoutCommentTargetSnapshotV1 = {
  schemaVersion: typeof SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION;
  targetType: 'workout_comment';
  comment: {
    author: SocialReportEvidenceAuthorV1;
    body: string;
    createdAt: string;
  };
  post: {
    author: SocialReportEvidenceAuthorV1;
    createdAt: string;
  };
};

export type SocialReportUnavailableTargetSnapshotV1 = {
  schemaVersion: typeof SOCIAL_REPORT_TARGET_SNAPSHOT_SCHEMA_VERSION;
  targetType: 'unavailable';
};

export type SocialReportTargetSnapshotV1 =
  | SocialReportProfileTargetSnapshotV1
  | SocialReportWorkoutPostTargetSnapshotV1
  | SocialReportWorkoutCommentTargetSnapshotV1
  | SocialReportUnavailableTargetSnapshotV1;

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
    postId: uuid('post_id'),
    commentId: uuid('comment_id'),
    reason: varchar('reason', { length: 32 })
      .$type<SocialReportReasonCode>()
      .notNull(),
    status: varchar('status', { length: 32 })
      .$type<SocialReportStatus>()
      .notNull()
      .default('received'),
    dedupeKey: varchar('dedupe_key', { length: 192 }).notNull(),
    snapshotVersion: integer('snapshot_version').notNull().default(1),
    targetSnapshot: jsonb('target_snapshot')
      .$type<SocialReportTargetSnapshotV1>()
      .notNull()
      .default(
        sql`'{"schemaVersion":1,"targetType":"unavailable"}'::jsonb`,
      ),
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
      'social_reports_dedupe_key_check',
      sql`char_length(btrim(${table.dedupeKey})) between 1 and 192`,
    ),
    check(
      'social_reports_target_shape_check',
      sql`(
        (${table.targetType} = 'profile' and ${table.postId} is null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_post' and ${table.postId} is not null and ${table.commentId} is null)
        or (${table.targetType} = 'workout_comment' and ${table.postId} is not null and ${table.commentId} is not null)
      )`,
    ),
    check(
      'social_reports_snapshot_version_check',
      sql`${table.snapshotVersion} = 1`,
    ),
    check(
      'social_reports_target_snapshot_object_check',
      sql`jsonb_typeof(${table.targetSnapshot}) = 'object'`,
    ),
    check(
      'social_reports_target_snapshot_version_check',
      sql`(${table.targetSnapshot} ->> 'schemaVersion') = '1'`,
    ),
    check(
      'social_reports_target_snapshot_type_check',
      sql`(${table.targetSnapshot} ->> 'targetType') = ${table.targetType}
        or (${table.targetSnapshot} ->> 'targetType') = 'unavailable'`,
    ),
    check(
      'social_reports_target_snapshot_size_check',
      sql`octet_length(${table.targetSnapshot}::text) <= 262144`,
    ),
  ],
);

export type SocialReportRow = typeof socialReports.$inferSelect;
