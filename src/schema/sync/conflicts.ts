import {
  bigint,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { devices } from '../devices.js';
import { users } from '../users.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';

export const conflicts = pgTable(
  'conflicts',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id').references(() => devices.id, {
      onDelete: 'set null',
    }),
    entityType: varchar('entity_type', { length: 96 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    conflictType: varchar('conflict_type', { length: 64 }).notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    baseRevision: bigint('base_revision', { mode: 'bigint' }),
    localRevision: bigint('local_revision', { mode: 'bigint' }),
    remoteRevision: bigint('remote_revision', { mode: 'bigint' }),
    localPayload: jsonb('local_payload').$type<Record<string, unknown>>(),
    remotePayload: jsonb('remote_payload').$type<Record<string, unknown>>(),
    resolvedPayload: jsonb('resolved_payload').$type<Record<string, unknown>>(),
    resolutionStrategy: varchar('resolution_strategy', { length: 64 }),
    resolutionIdempotencyKey: varchar('resolution_idempotency_key', {
      length: 255,
    }),
    resolutionRequestHash: varchar('resolution_request_hash', { length: 64 }),
    resolvedByDeviceId: uuid('resolved_by_device_id').references(
      () => devices.id,
      { onDelete: 'set null' },
    ),
    reason: text('reason'),
    detectedAt: timestamp('detected_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp('resolved_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    createUserIndex('conflicts', table),
    uniqueIndex('conflicts_entity_unique').on(
      table.userId,
      table.entityType,
      table.entityId,
      table.baseRevision,
    ),
    uniqueIndex('conflicts_resolution_idempotency_unique').on(
      table.userId,
      table.resolutionIdempotencyKey,
    ),
    index('conflicts_status_idx').on(table.status),
    ...createSyncIndexes('conflicts', table),
  ],
);

export type ConflictRow = typeof conflicts.$inferSelect;
export type NewConflictRow = typeof conflicts.$inferInsert;
