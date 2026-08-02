import {
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from '../common.js';
import { users } from '../users.js';

export const recoveryCheckIns = pgTable(
  'recovery_check_ins',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recordedAt: timestamp('recorded_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    sleepDurationHours: numeric('sleep_duration_hours', {
      precision: 4,
      scale: 2,
      mode: 'number',
    }),
    sleepQuality: smallint('sleep_quality'),
    fatigue: smallint('fatigue'),
    soreness: smallint('soreness'),
    stress: smallint('stress'),
    painInterference: smallint('pain_interference'),
    readiness: smallint('readiness'),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('recovery_check_ins_user_recorded_at_unique').on(
      table.userId,
      table.recordedAt,
    ),
    index('recovery_check_ins_user_recorded_at_idx').on(
      table.userId,
      table.recordedAt,
    ),
    ...createSyncIndexes('recovery_check_ins', table),
  ],
);

export type RecoveryCheckInRow = typeof recoveryCheckIns.$inferSelect;
export type NewRecoveryCheckInRow = typeof recoveryCheckIns.$inferInsert;
