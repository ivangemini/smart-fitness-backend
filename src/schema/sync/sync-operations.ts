import {
  bigint,
  index,
  jsonb,
  pgTable,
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

export const syncOperations = pgTable(
  'sync_operations',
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
    operationType: varchar('operation_type', { length: 32 }).notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    baseRevision: bigint('base_revision', { mode: 'bigint' }),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    error: jsonb('error').$type<Record<string, unknown>>(),
    idempotencyKey: varchar('idempotency_key', { length: 255 }).notNull(),
    appliedAt: timestamp('applied_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    createUserIndex('sync_operations', table),
    uniqueIndex('sync_operations_user_id_idempotency_key_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    index('sync_operations_entity_idx').on(table.entityType, table.entityId),
    ...createSyncIndexes('sync_operations', table),
  ],
);

export type SyncOperationRow = typeof syncOperations.$inferSelect;
export type NewSyncOperationRow = typeof syncOperations.$inferInsert;
