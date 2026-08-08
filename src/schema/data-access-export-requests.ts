import { sql } from 'drizzle-orm';
import {
  char,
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
import { users } from './users.js';

export const dataAccessExportRequests = pgTable(
  'data_access_export_requests',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requestReference: varchar('request_reference', { length: 128 }).notNull(),
    auditSchemaVersion: integer('audit_schema_version').notNull(),
    preparationSchemaVersion: integer('preparation_schema_version').notNull(),
    format: varchar('format', { length: 16 }).notNull(),
    surfaceIds: jsonb('surface_ids').$type<string[]>().notNull(),
    requestFingerprint: char('request_fingerprint', { length: 64 }).notNull(),
    idempotencyKeyHash: char('idempotency_key_hash', { length: 64 }),
    identityReverifiedAt: timestamp('identity_reverified_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('data_access_export_requests_reference_unique').on(
      table.requestReference,
    ),
    uniqueIndex('data_access_export_requests_id_user_unique').on(
      table.id,
      table.userId,
    ),
    uniqueIndex('data_access_export_requests_user_idempotency_unique').on(
      table.userId,
      table.idempotencyKeyHash,
    ),
    index('data_access_export_requests_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    check(
      'data_access_export_requests_audit_schema_version_check',
      sql`${table.auditSchemaVersion} = 1`,
    ),
    check(
      'data_access_export_requests_preparation_schema_version_check',
      sql`${table.preparationSchemaVersion} = 1`,
    ),
    check(
      'data_access_export_requests_format_check',
      sql`${table.format} = 'json_v1'`,
    ),
    check(
      'data_access_export_requests_surface_ids_check',
      sql`jsonb_typeof(${table.surfaceIds}) = 'array'
        and jsonb_array_length(${table.surfaceIds}) between 1 and 7
        and ${table.surfaceIds} <@ '["profile_and_account_metadata","workouts_programs_and_exercises","nutrition_and_meal_data","progress_measurements_and_weight","limitations_recovery_and_safety_context","coach_reviews_proposals_and_run_history","social_relationships_and_account_activity"]'::jsonb`,
    ),
    check(
      'data_access_export_requests_request_fingerprint_check',
      sql`${table.requestFingerprint} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'data_access_export_requests_idempotency_key_hash_check',
      sql`${table.idempotencyKeyHash} is null or ${table.idempotencyKeyHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'data_access_export_requests_reverification_time_check',
      sql`${table.identityReverifiedAt} <= ${table.createdAt}`,
    ),
  ],
);

export type DataAccessExportRequestRow =
  typeof dataAccessExportRequests.$inferSelect;
export type NewDataAccessExportRequestRow =
  typeof dataAccessExportRequests.$inferInsert;
