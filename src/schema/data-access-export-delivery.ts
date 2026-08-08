import { sql } from 'drizzle-orm';
import {
  char,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { dataAccessExportRequests } from './data-access-export-requests.js';
import { users } from './users.js';

export const DATA_ACCESS_EXPORT_ARTIFACT_STATES = [
  'pending_storage',
  'available',
  'revoked',
  'failed',
  'deleted',
] as const;
export type DataAccessExportArtifactState =
  (typeof DATA_ACCESS_EXPORT_ARTIFACT_STATES)[number];

export const DATA_ACCESS_EXPORT_ARTIFACT_FAILURE_CODES = [
  'storage_unavailable',
  'storage_integrity_mismatch',
  'generation_drift',
  'cleanup_failed',
] as const;
export type DataAccessExportArtifactFailureCode =
  (typeof DATA_ACCESS_EXPORT_ARTIFACT_FAILURE_CODES)[number];

export const DATA_ACCESS_EXPORT_CLEANUP_STATUSES = [
  'pending',
  'claimed',
  'completed',
] as const;
export type DataAccessExportCleanupStatus =
  (typeof DATA_ACCESS_EXPORT_CLEANUP_STATUSES)[number];

export const dataAccessExportArtifacts = pgTable(
  'data_access_export_artifacts',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    artifactReference: uuid('artifact_reference').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id')
      .notNull()
      .references(() => dataAccessExportRequests.id, { onDelete: 'cascade' }),
    deliverySchemaVersion: integer('delivery_schema_version').notNull(),
    objectKey: varchar('object_key', { length: 256 }).notNull(),
    filename: varchar('filename', { length: 128 }).notNull(),
    mediaType: varchar('media_type', { length: 64 }).notNull(),
    byteLength: integer('byte_length').notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    state: varchar('state', { length: 32 })
      .$type<DataAccessExportArtifactState>()
      .notNull(),
    failureCode: varchar('failure_code', {
      length: 64,
    }).$type<DataAccessExportArtifactFailureCode | null>(),
    stateVersion: integer('state_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    availableAt: timestamp('available_at', {
      withTimezone: true,
      mode: 'date',
    }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    failedAt: timestamp('failed_at', { withTimezone: true, mode: 'date' }),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('data_access_export_artifacts_reference_unique').on(
      table.artifactReference,
    ),
    uniqueIndex('data_access_export_artifacts_request_unique').on(
      table.requestId,
    ),
    uniqueIndex('data_access_export_artifacts_object_key_unique').on(
      table.objectKey,
    ),
    uniqueIndex('data_access_export_artifacts_id_user_unique').on(
      table.id,
      table.userId,
    ),
    index('data_access_export_artifacts_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('data_access_export_artifacts_state_expiry_idx').on(
      table.state,
      table.expiresAt,
      table.id,
    ),
    foreignKey({
      name: 'data_access_export_artifacts_request_owner_fk',
      columns: [table.requestId, table.userId],
      foreignColumns: [
        dataAccessExportRequests.id,
        dataAccessExportRequests.userId,
      ],
    }).onDelete('cascade'),
    check(
      'data_access_export_artifacts_delivery_schema_check',
      sql`${table.deliverySchemaVersion} = 1`,
    ),
    check(
      'data_access_export_artifacts_object_key_check',
      sql`${table.objectKey} = 'private/data-access-export/v1/' || ${table.artifactReference}::text || '.json'`,
    ),
    check(
      'data_access_export_artifacts_filename_check',
      sql`${table.filename} = 'smart-fitness-data-export.json'`,
    ),
    check(
      'data_access_export_artifacts_media_type_check',
      sql`${table.mediaType} = 'application/json'`,
    ),
    check(
      'data_access_export_artifacts_byte_length_check',
      sql`${table.byteLength} between 1 and 8388608`,
    ),
    check(
      'data_access_export_artifacts_sha256_check',
      sql`${table.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'data_access_export_artifacts_state_check',
      sql`${table.state} in ('pending_storage', 'available', 'revoked', 'failed', 'deleted')`,
    ),
    check(
      'data_access_export_artifacts_failure_code_check',
      sql`${table.failureCode} is null or ${table.failureCode} in ('storage_unavailable', 'storage_integrity_mismatch', 'generation_drift', 'cleanup_failed')`,
    ),
    check(
      'data_access_export_artifacts_state_version_check',
      sql`${table.stateVersion} >= 1`,
    ),
    check(
      'data_access_export_artifacts_retention_check',
      sql`${table.expiresAt} > ${table.createdAt} and ${table.expiresAt} <= ${table.createdAt} + interval '24 hours'`,
    ),
    check(
      'data_access_export_artifacts_timestamp_check',
      sql`(${table.availableAt} is null or ${table.availableAt} >= ${table.createdAt})
        and (${table.revokedAt} is null or ${table.revokedAt} >= ${table.createdAt})
        and (${table.failedAt} is null or ${table.failedAt} >= ${table.createdAt})
        and (${table.deletedAt} is null or ${table.deletedAt} >= ${table.createdAt})`,
    ),
    check(
      'data_access_export_artifacts_lifecycle_shape_check',
      sql`(
        ${table.state} = 'pending_storage'
        and ${table.availableAt} is null
        and ${table.revokedAt} is null
        and ${table.failedAt} is null
        and ${table.deletedAt} is null
        and ${table.failureCode} is null
      ) or (
        ${table.state} = 'available'
        and ${table.availableAt} is not null
        and ${table.revokedAt} is null
        and ${table.failedAt} is null
        and ${table.deletedAt} is null
        and ${table.failureCode} is null
      ) or (
        ${table.state} = 'revoked'
        and ${table.revokedAt} is not null
        and ${table.failedAt} is null
        and ${table.deletedAt} is null
        and ${table.failureCode} is null
      ) or (
        ${table.state} = 'failed'
        and ${table.failedAt} is not null
        and ${table.deletedAt} is null
        and ${table.failureCode} is not null
      ) or (
        ${table.state} = 'deleted'
        and ${table.deletedAt} is not null
      )`,
    ),
  ],
);

export const dataAccessExportDownloadGrants = pgTable(
  'data_access_export_download_grants',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    artifactId: uuid('artifact_id')
      .notNull()
      .references(() => dataAccessExportArtifacts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deliverySchemaVersion: integer('delivery_schema_version').notNull(),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    issuedAt: timestamp('issued_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('data_access_export_download_grants_token_hash_unique').on(
      table.tokenHash,
    ),
    index('data_access_export_download_grants_artifact_expiry_idx').on(
      table.artifactId,
      table.expiresAt,
      table.id,
    ),
    index('data_access_export_download_grants_user_artifact_idx').on(
      table.userId,
      table.artifactId,
      table.id,
    ),
    foreignKey({
      name: 'data_access_export_download_grants_artifact_owner_fk',
      columns: [table.artifactId, table.userId],
      foreignColumns: [
        dataAccessExportArtifacts.id,
        dataAccessExportArtifacts.userId,
      ],
    }).onDelete('cascade'),
    check(
      'data_access_export_download_grants_delivery_schema_check',
      sql`${table.deliverySchemaVersion} = 1`,
    ),
    check(
      'data_access_export_download_grants_token_hash_check',
      sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'data_access_export_download_grants_window_check',
      sql`${table.expiresAt} > ${table.issuedAt} and ${table.expiresAt} <= ${table.issuedAt} + interval '15 minutes'`,
    ),
    check(
      'data_access_export_download_grants_revocation_check',
      sql`${table.revokedAt} is null or ${table.revokedAt} >= ${table.issuedAt}`,
    ),
  ],
);

export const dataAccessExportCleanupOperations = pgTable(
  'data_access_export_cleanup_operations',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    artifactId: uuid('artifact_id')
      .notNull()
      .references(() => dataAccessExportArtifacts.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 16 })
      .$type<DataAccessExportCleanupStatus>()
      .notNull()
      .default('pending'),
    dueAt: timestamp('due_at', { withTimezone: true, mode: 'date' }).notNull(),
    claimToken: uuid('claim_token'),
    claimLeaseExpiresAt: timestamp('claim_lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastErrorCode: varchar('last_error_code', { length: 80 }),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('data_access_export_cleanup_operations_artifact_unique').on(
      table.artifactId,
    ),
    index('data_access_export_cleanup_operations_due_idx').on(
      table.status,
      table.dueAt,
      table.id,
    ),
    index('data_access_export_cleanup_operations_lease_idx').on(
      table.status,
      table.claimLeaseExpiresAt,
      table.id,
    ),
    check(
      'data_access_export_cleanup_operations_status_check',
      sql`${table.status} in ('pending', 'claimed', 'completed')`,
    ),
    check(
      'data_access_export_cleanup_operations_claim_check',
      sql`(
        ${table.status} = 'claimed'
        and ${table.claimToken} is not null
        and ${table.claimLeaseExpiresAt} is not null
        and ${table.completedAt} is null
      ) or (
        ${table.status} = 'pending'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.completedAt} is null
      ) or (
        ${table.status} = 'completed'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.completedAt} is not null
      )`,
    ),
    check(
      'data_access_export_cleanup_operations_attempt_check',
      sql`${table.attemptCount} between 0 and 100`,
    ),
    check(
      'data_access_export_cleanup_operations_error_check',
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^[A-Z0-9_]{3,80}$'`,
    ),
  ],
);

export type DataAccessExportArtifactRow =
  typeof dataAccessExportArtifacts.$inferSelect;
export type NewDataAccessExportArtifactRow =
  typeof dataAccessExportArtifacts.$inferInsert;
export type DataAccessExportDownloadGrantRow =
  typeof dataAccessExportDownloadGrants.$inferSelect;
export type NewDataAccessExportDownloadGrantRow =
  typeof dataAccessExportDownloadGrants.$inferInsert;
export type DataAccessExportCleanupOperationRow =
  typeof dataAccessExportCleanupOperations.$inferSelect;
