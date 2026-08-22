import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';

export const adminRoles = [
  'owner',
  'admin',
  'moderator',
  'support',
  'editor',
] as const;

export type AdminRole = (typeof adminRoles)[number];

export const adminRoleAssignments = pgTable(
  'admin_role_assignments',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 24 }).$type<AdminRole>().notNull(),
    active: boolean('active').notNull().default(true),
    grantedByUserId: uuid('granted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('admin_role_assignments_role_active_idx').on(
      table.role,
      table.active,
    ),
    check(
      'admin_role_assignments_role_check',
      sql`${table.role} in ('owner', 'admin', 'moderator', 'support', 'editor')`,
    ),
  ],
);

export type AdminAuditMetadata = Record<
  string,
  string | number | boolean | null
>;

export const adminAuditEvents = pgTable(
  'admin_audit_events',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorRole: varchar('actor_role', { length: 24 })
      .$type<AdminRole>()
      .notNull(),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 64 }).notNull(),
    targetId: varchar('target_id', { length: 128 }),
    outcome: varchar('outcome', { length: 24 }).notNull().default('succeeded'),
    requestId: varchar('request_id', { length: 128 }).notNull(),
    metadata: jsonb('metadata')
      .$type<AdminAuditMetadata>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('admin_audit_events_created_at_idx').on(table.createdAt, table.id),
    index('admin_audit_events_actor_idx').on(
      table.actorUserId,
      table.createdAt,
    ),
    index('admin_audit_events_action_idx').on(table.action, table.createdAt),
    check(
      'admin_audit_events_actor_role_check',
      sql`${table.actorRole} in ('owner', 'admin', 'moderator', 'support', 'editor')`,
    ),
    check(
      'admin_audit_events_action_check',
      sql`${table.action} ~ '^[a-z][a-z0-9_.:-]{0,99}$'`,
    ),
    check(
      'admin_audit_events_target_type_check',
      sql`${table.targetType} ~ '^[a-z][a-z0-9_.:-]{0,63}$'`,
    ),
    check(
      'admin_audit_events_outcome_check',
      sql`${table.outcome} in ('succeeded', 'rejected', 'failed')`,
    ),
  ],
);

export const adminAccountControls = pgTable(
  'admin_account_controls',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    suspendedAt: timestamp('suspended_at', {
      withTimezone: true,
      mode: 'date',
    }),
    suspendedByUserId: uuid('suspended_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    suspensionReasonCode: varchar('suspension_reason_code', { length: 64 }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('admin_account_controls_suspended_at_idx').on(table.suspendedAt),
    check(
      'admin_account_controls_reason_code_check',
      sql`${table.suspensionReasonCode} is null or ${table.suspensionReasonCode} ~ '^[a-z][a-z0-9_.:-]{0,63}$'`,
    ),
    check(
      'admin_account_controls_suspension_shape_check',
      sql`(${table.suspendedAt} is null and ${table.suspensionReasonCode} is null) or (${table.suspendedAt} is not null and ${table.suspensionReasonCode} is not null)`,
    ),
  ],
);

export const adminFeatureFlags = pgTable(
  'admin_feature_flags',
  {
    key: varchar('key', { length: 120 }).primaryKey(),
    enabled: boolean('enabled').notNull().default(false),
    description: varchar('description', { length: 400 }),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'admin_feature_flags_key_check',
      sql`${table.key} ~ '^[a-z][a-z0-9_.-]{0,119}$'`,
    ),
  ],
);

export type AdminRoleAssignmentRow = typeof adminRoleAssignments.$inferSelect;
export type AdminAuditEventRow = typeof adminAuditEvents.$inferSelect;
export type AdminAccountControlRow = typeof adminAccountControls.$inferSelect;
export type AdminFeatureFlagRow = typeof adminFeatureFlags.$inferSelect;
