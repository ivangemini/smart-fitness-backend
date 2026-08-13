import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { labDocuments } from './labs.js';
import { users } from './users.js';

export const labInterpretationRuns = pgTable(
  'lab_interpretation_runs',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id').notNull(),
    status: varchar('status', { length: 24 }).notNull(),
    contextVersion: integer('context_version').notNull(),
    outputVersion: integer('output_version'),
    provider: varchar('provider', { length: 80 }),
    model: varchar('model', { length: 160 }),
    findingCount: integer('finding_count'),
    inputMarkerCount: integer('input_marker_count').notNull(),
    previousDocumentId: uuid('previous_document_id'),
    latencyMs: integer('latency_ms'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    errorCode: varchar('error_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    foreignKey({
      name: 'lab_interpretation_runs_document_owner_fk',
      columns: [table.documentId, table.userId],
      foreignColumns: [labDocuments.id, labDocuments.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'lab_interpretation_runs_previous_document_owner_fk',
      columns: [table.previousDocumentId, table.userId],
      foreignColumns: [labDocuments.id, labDocuments.userId],
    }),
    index('lab_interpretation_runs_owner_document_created_idx').on(
      table.userId,
      table.documentId,
      table.createdAt,
      table.id,
    ),
    index('lab_interpretation_runs_status_created_idx').on(
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'lab_interpretation_runs_status_check',
      sql`${table.status} in ('started', 'succeeded', 'failed')`,
    ),
    check(
      'lab_interpretation_runs_context_version_check',
      sql`${table.contextVersion} > 0`,
    ),
    check(
      'lab_interpretation_runs_output_version_check',
      sql`${table.outputVersion} is null or ${table.outputVersion} > 0`,
    ),
    check(
      'lab_interpretation_runs_finding_count_check',
      sql`${table.findingCount} is null or ${table.findingCount} between 0 and 12`,
    ),
    check(
      'lab_interpretation_runs_input_marker_count_check',
      sql`${table.inputMarkerCount} between 1 and 200`,
    ),
    check(
      'lab_interpretation_runs_latency_check',
      sql`${table.latencyMs} is null or ${table.latencyMs} >= 0`,
    ),
    check(
      'lab_interpretation_runs_token_check',
      sql`(${table.inputTokens} is null or ${table.inputTokens} >= 0) and (${table.outputTokens} is null or ${table.outputTokens} >= 0)`,
    ),
    check(
      'lab_interpretation_runs_completion_check',
      sql`(${table.status} = 'started' and ${table.completedAt} is null) or (${table.status} <> 'started' and ${table.completedAt} is not null)`,
    ),
  ],
);

export type LabInterpretationRunRow = typeof labInterpretationRuns.$inferSelect;
