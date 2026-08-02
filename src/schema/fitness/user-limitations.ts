import {
  date,
  index,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from '../common.js';
import { users } from '../users.js';

export type UserLimitationKind =
  'injury' | 'pain' | 'mobility' | 'medical_restriction' | 'other';

export type UserLimitationSide =
  'left' | 'right' | 'bilateral' | 'midline' | 'not_applicable';

export type UserLimitationSeverity = 'mild' | 'moderate' | 'severe';
export type UserLimitationStatus = 'active' | 'resolved';
export type UserLimitationTrainingImpact =
  'monitor' | 'reduce_load' | 'avoid_movement' | 'pause_training';

export const userLimitations = pgTable(
  'user_limitations',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).$type<UserLimitationKind>().notNull(),
    bodyRegion: varchar('body_region', { length: 64 }).notNull(),
    side: varchar('side', { length: 24 }).$type<UserLimitationSide>().notNull(),
    severity: varchar('severity', { length: 16 })
      .$type<UserLimitationSeverity>()
      .notNull(),
    status: varchar('status', { length: 16 })
      .$type<UserLimitationStatus>()
      .notNull(),
    trainingImpact: varchar('training_impact', { length: 32 })
      .$type<UserLimitationTrainingImpact>()
      .notNull(),
    movementPatterns: jsonb('movement_patterns')
      .$type<string[]>()
      .notNull()
      .default([]),
    onsetDate: date('onset_date', { mode: 'date' }),
    resolvedDate: date('resolved_date', { mode: 'date' }),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('user_limitations_user_id_id_unique').on(
      table.userId,
      table.id,
    ),
    index('user_limitations_user_status_idx').on(table.userId, table.status),
    index('user_limitations_training_impact_idx').on(table.trainingImpact),
    index('user_limitations_body_region_idx').on(table.bodyRegion),
    ...createSyncIndexes('user_limitations', table),
  ],
);

export type UserLimitationRow = typeof userLimitations.$inferSelect;
export type NewUserLimitationRow = typeof userLimitations.$inferInsert;
