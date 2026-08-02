import {
  pgTable,
  index,
  integer,
  jsonb,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';

export const workoutTemplates = pgTable(
  'workout_templates',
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
    cadencePerWeek: integer('cadence_per_week').notNull(),
    templateData: jsonb('template_data').$type<Record<string, unknown>>(),
  },
  (table) => [
    createUserIndex('workout_templates', table),
    index('workout_templates_name_idx').on(table.name),
    ...createSyncIndexes('workout_templates', table),
  ],
);

export type WorkoutTemplateRow = typeof workoutTemplates.$inferSelect;
export type NewWorkoutTemplateRow = typeof workoutTemplates.$inferInsert;
