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

export const bodyMeasurements = pgTable(
  'body_measurements',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    measuredAt: timestamp('measured_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    measurementType: varchar('measurement_type', { length: 64 }).notNull(),
    bodyPart: varchar('body_part', { length: 64 }),
    value: numeric('value', {
      precision: 8,
      scale: 3,
      mode: 'number',
    }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    notes: text('notes'),
  },
  (table) => [
    createUserIndex('body_measurements', table),
    index('body_measurements_measured_at_idx').on(table.measuredAt),
    ...createSyncIndexes('body_measurements', table),
  ],
);

export type BodyMeasurementRow = typeof bodyMeasurements.$inferSelect;
export type NewBodyMeasurementRow = typeof bodyMeasurements.$inferInsert;
