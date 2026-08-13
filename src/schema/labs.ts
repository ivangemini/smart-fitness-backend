import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgTable,
  real,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';

export const labDocuments = pgTable(
  'lab_documents',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 })
      .notNull()
      .default('pending_upload'),
    originalFileName: varchar('original_file_name', { length: 255 }).notNull(),
    mediaType: varchar('media_type', { length: 64 }).notNull(),
    declaredByteSize: integer('declared_byte_size').notNull(),
    objectKey: varchar('object_key', { length: 512 }).notNull(),
    uploadExpiresAt: timestamp('upload_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true, mode: 'date' }),
    collectedAt: timestamp('collected_at', {
      withTimezone: true,
      mode: 'date',
    }),
    pageCount: integer('page_count'),
    failureCode: varchar('failure_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    confirmedAt: timestamp('confirmed_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('lab_documents_object_key_unique').on(table.objectKey),
    uniqueIndex('lab_documents_id_user_unique').on(table.id, table.userId),
    index('lab_documents_owner_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index('lab_documents_owner_status_idx').on(
      table.userId,
      table.status,
      table.id,
    ),
    check(
      'lab_documents_status_check',
      sql`${table.status} in ('pending_upload', 'uploaded', 'processing', 'review_required', 'confirmed', 'failed')`,
    ),
    check(
      'lab_documents_media_type_check',
      sql`${table.mediaType} in ('application/pdf', 'image/jpeg', 'image/png', 'image/heic')`,
    ),
    check(
      'lab_documents_declared_byte_size_check',
      sql`${table.declaredByteSize} between 1 and 26214400`,
    ),
    check(
      'lab_documents_object_key_check',
      sql`${table.objectKey} like 'private/labs/v1/%'`,
    ),
    check(
      'lab_documents_page_count_check',
      sql`${table.pageCount} is null or ${table.pageCount} > 0`,
    ),
    check(
      'lab_documents_confirmed_at_check',
      sql`(${table.status} = 'confirmed' and ${table.confirmedAt} is not null) or (${table.status} <> 'confirmed' and ${table.confirmedAt} is null)`,
    ),
  ],
);

export const labResultDrafts = pgTable(
  'lab_result_drafts',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    documentId: uuid('document_id')
      .notNull()
      .references(() => labDocuments.id, { onDelete: 'cascade' }),
    sourceIndex: integer('source_index').notNull(),
    sourceLabel: varchar('source_label', { length: 200 }).notNull(),
    sourceValue: doublePrecision('source_value').notNull(),
    sourceUnit: varchar('source_unit', { length: 64 }).notNull(),
    sourceReferenceText: varchar('source_reference_text', { length: 400 }),
    referenceLow: doublePrecision('reference_low'),
    referenceHigh: doublePrecision('reference_high'),
    referenceUnit: varchar('reference_unit', { length: 64 }),
    markerConfidence: real('marker_confidence').notNull(),
    valueConfidence: real('value_confidence').notNull(),
    unitConfidence: real('unit_confidence').notNull(),
    referenceIntervalConfidence: real('reference_interval_confidence'),
    normalizedMarkerId: varchar('normalized_marker_id', { length: 128 }),
    normalizedValue: doublePrecision('normalized_value'),
    normalizedUnit: varchar('normalized_unit', { length: 64 }),
    semanticState: varchar('semantic_state', { length: 40 })
      .notNull()
      .default('unknown'),
    reviewState: varchar('review_state', { length: 24 })
      .notNull()
      .default('unreviewed'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('lab_result_drafts_document_source_unique').on(
      table.documentId,
      table.sourceIndex,
    ),
    uniqueIndex('lab_result_drafts_id_document_unique').on(
      table.id,
      table.documentId,
    ),
    index('lab_result_drafts_document_review_idx').on(
      table.documentId,
      table.reviewState,
      table.sourceIndex,
    ),
    check(
      'lab_result_drafts_source_index_check',
      sql`${table.sourceIndex} >= 0`,
    ),
    check(
      'lab_result_drafts_semantic_state_check',
      sql`${table.semanticState} in ('unknown', 'in_range', 'borderline', 'out_of_range', 'significantly_out_of_range')`,
    ),
    check(
      'lab_result_drafts_review_state_check',
      sql`${table.reviewState} in ('unreviewed', 'accepted', 'corrected', 'excluded')`,
    ),
    check(
      'lab_result_drafts_confidence_check',
      sql`${table.markerConfidence} between 0 and 1 and ${table.valueConfidence} between 0 and 1 and ${table.unitConfidence} between 0 and 1 and (${table.referenceIntervalConfidence} is null or ${table.referenceIntervalConfidence} between 0 and 1)`,
    ),
    check(
      'lab_result_drafts_reference_range_check',
      sql`${table.referenceLow} is null or ${table.referenceHigh} is null or ${table.referenceLow} <= ${table.referenceHigh}`,
    ),
    check(
      'lab_result_drafts_normalized_shape_check',
      sql`(${table.normalizedMarkerId} is null and ${table.normalizedValue} is null and ${table.normalizedUnit} is null) or (${table.normalizedMarkerId} is not null and ${table.normalizedValue} is not null and ${table.normalizedUnit} is not null)`,
    ),
  ],
);

export const labResults = pgTable(
  'lab_results',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id').notNull(),
    sourceDraftId: uuid('source_draft_id').notNull(),
    markerId: varchar('marker_id', { length: 128 }).notNull(),
    value: doublePrecision('value').notNull(),
    unit: varchar('unit', { length: 64 }).notNull(),
    sourceValue: doublePrecision('source_value').notNull(),
    sourceUnit: varchar('source_unit', { length: 64 }).notNull(),
    referenceLow: doublePrecision('reference_low'),
    referenceHigh: doublePrecision('reference_high'),
    referenceUnit: varchar('reference_unit', { length: 64 }),
    semanticState: varchar('semantic_state', { length: 40 }).notNull(),
    collectedAt: timestamp('collected_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'lab_results_document_owner_fk',
      columns: [table.documentId, table.userId],
      foreignColumns: [labDocuments.id, labDocuments.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'lab_results_source_draft_document_fk',
      columns: [table.sourceDraftId, table.documentId],
      foreignColumns: [labResultDrafts.id, labResultDrafts.documentId],
    }).onDelete('cascade'),
    uniqueIndex('lab_results_source_draft_unique').on(table.sourceDraftId),
    index('lab_results_owner_marker_collected_idx').on(
      table.userId,
      table.markerId,
      table.collectedAt,
      table.id,
    ),
    index('lab_results_document_idx').on(
      table.documentId,
      table.markerId,
      table.id,
    ),
    check(
      'lab_results_semantic_state_check',
      sql`${table.semanticState} in ('unknown', 'in_range', 'borderline', 'out_of_range', 'significantly_out_of_range')`,
    ),
    check(
      'lab_results_reference_range_check',
      sql`${table.referenceLow} is null or ${table.referenceHigh} is null or ${table.referenceLow} <= ${table.referenceHigh}`,
    ),
  ],
);

export const labProcessingJobs = pgTable(
  'lab_processing_jobs',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    documentId: uuid('document_id')
      .notNull()
      .references(() => labDocuments.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 24 }).notNull(),
    status: varchar('status', { length: 24 }).notNull().default('queued'),
    attempt: integer('attempt').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    lockedAt: timestamp('locked_at', { withTimezone: true, mode: 'date' }),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    errorCode: varchar('error_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('lab_processing_jobs_queue_idx').on(
      table.status,
      table.availableAt,
      table.createdAt,
      table.id,
    ),
    index('lab_processing_jobs_document_idx').on(
      table.documentId,
      table.createdAt,
      table.id,
    ),
    check(
      'lab_processing_jobs_kind_check',
      sql`${table.kind} in ('extract', 'interpret')`,
    ),
    check(
      'lab_processing_jobs_status_check',
      sql`${table.status} in ('queued', 'running', 'succeeded', 'failed')`,
    ),
    check('lab_processing_jobs_attempt_check', sql`${table.attempt} >= 0`),
  ],
);

export type LabDocumentRow = typeof labDocuments.$inferSelect;
export type LabResultDraftRow = typeof labResultDrafts.$inferSelect;
export type LabResultRow = typeof labResults.$inferSelect;
export type LabProcessingJobRow = typeof labProcessingJobs.$inferSelect;
