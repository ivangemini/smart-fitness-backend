import { pgTable, index, integer, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';

export const nutritionTargets = pgTable(
  'nutrition_targets',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    effectiveFrom: timestamp('effective_from', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    effectiveTo: timestamp('effective_to', {
      withTimezone: true,
      mode: 'date',
    }),
    calories: integer('calories').notNull(),
    proteinGrams: integer('protein_grams').notNull(),
    carbsGrams: integer('carbs_grams').notNull(),
    fatGrams: integer('fat_grams').notNull(),
    fiberGrams: integer('fiber_grams'),
    waterMl: integer('water_ml'),
  },
  (table) => [
    createUserIndex('nutrition_targets', table),
    index('nutrition_targets_effective_from_idx').on(table.effectiveFrom),
    ...createSyncIndexes('nutrition_targets', table),
  ],
);

export type NutritionTargetRow = typeof nutritionTargets.$inferSelect;
export type NewNutritionTargetRow = typeof nutritionTargets.$inferInsert;
