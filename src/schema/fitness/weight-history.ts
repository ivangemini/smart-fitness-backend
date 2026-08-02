import {
  pgTable,
  index,
  numeric,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';

export const weightHistory = pgTable(
  'weight_history',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    measuredAt: timestamp('measured_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    value: numeric('value', {
      precision: 8,
      scale: 3,
      mode: 'number',
    }).notNull(),
    unit: varchar('unit', { length: 16 }).notNull(),
    source: varchar('source', { length: 64 }),
    notes: text('notes'),
  },
  (table) => [
    createUserIndex('weight_history', table),
    index('weight_history_measured_at_idx').on(table.measuredAt),
    ...createSyncIndexes('weight_history', table),
  ],
);

export type WeightHistoryRow = typeof weightHistory.$inferSelect;
export type NewWeightHistoryRow = typeof weightHistory.$inferInsert;
