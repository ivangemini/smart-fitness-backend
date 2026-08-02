import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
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

export const trainingPrograms = pgTable(
  'training_programs',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 160 }).notNull(),
    description: text('description'),
    goal: varchar('goal', { length: 160 }).notNull(),
    difficulty: varchar('difficulty', { length: 32 }).notNull(),
    durationWeeks: integer('duration_weeks').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }),
    programData: jsonb('program_data').$type<Record<string, unknown>>(),
  },
  (table) => [
    createUserIndex('training_programs', table),
    index('training_programs_name_idx').on(table.name),
    ...createSyncIndexes('training_programs', table),
  ],
);

export type TrainingProgramRow = typeof trainingPrograms.$inferSelect;
export type NewTrainingProgramRow = typeof trainingPrograms.$inferInsert;
