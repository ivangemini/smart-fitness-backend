import {
  boolean,
  index,
  jsonb,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';
import { users } from '../users.js';

export const customExercises = pgTable(
  'custom_exercises',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 160 }).notNull(),
    muscleGroup: varchar('muscle_group', { length: 120 }),
    isCustom: boolean('is_custom').notNull().default(true),
    exerciseData: jsonb('exercise_data')
      .$type<Record<string, unknown>>()
      .notNull(),
  },
  (table) => [
    uniqueIndex('custom_exercises_user_id_id_unique').on(
      table.userId,
      table.id,
    ),
    createUserIndex('custom_exercises', table),
    index('custom_exercises_name_idx').on(table.name),
    ...createSyncIndexes('custom_exercises', table),
  ],
);

export type CustomExerciseRow = typeof customExercises.$inferSelect;
export type NewCustomExerciseRow = typeof customExercises.$inferInsert;
