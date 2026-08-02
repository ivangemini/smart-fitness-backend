import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from '../common.js';

export const exerciseCatalog = pgTable(
  'exercise_catalog',
  {
    ...createSyncColumns(),
    name: varchar('name', { length: 160 }).notNull(),
    category: varchar('category', { length: 120 }),
    muscleGroup: varchar('muscle_group', { length: 120 }),
    equipment: varchar('equipment', { length: 160 }),
    movementPattern: varchar('movement_pattern', { length: 120 }),
    difficulty: varchar('difficulty', { length: 32 }),
    exerciseType: varchar('exercise_type', { length: 32 }),
    estimatedSetupTime: integer('estimated_setup_time'),
    instructions: text('instructions'),
    tips: text('tips'),
    isCustom: boolean('is_custom').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (table) => [
    uniqueIndex('exercise_catalog_name_unique').on(table.name),
    ...createSyncIndexes('exercise_catalog', table),
  ],
);

export type ExerciseCatalogRow = typeof exerciseCatalog.$inferSelect;
export type NewExerciseCatalogRow = typeof exerciseCatalog.$inferInsert;
