import { pgTable, index, integer, numeric, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { foodCatalog } from '../catalog/food-catalog.js';
import { users } from '../users.js';
import { createSyncColumns, createSyncIndexes, createUserIndex } from '../common.js';

export const foodEntries = pgTable(
  'food_entries',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    foodCatalogId: uuid('food_catalog_id').references(() => foodCatalog.id, {
      onDelete: 'set null',
    }),
    consumedAt: timestamp('consumed_at', { withTimezone: true, mode: 'date' }).notNull(),
    mealType: varchar('meal_type', { length: 32 }).notNull(),
    quantity: numeric('quantity', { precision: 12, scale: 3, mode: 'number' }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    calories: integer('calories').notNull(),
    proteinGrams: numeric('protein_grams', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    carbsGrams: numeric('carbs_grams', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    fatGrams: numeric('fat_grams', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    notes: text('notes'),
  },
  (table) => [
    createUserIndex('food_entries', table),
    index('food_entries_food_catalog_id_idx').on(table.foodCatalogId),
    index('food_entries_consumed_at_idx').on(table.consumedAt),
    ...createSyncIndexes('food_entries', table),
  ],
);

export type FoodEntryRow = typeof foodEntries.$inferSelect;
export type NewFoodEntryRow = typeof foodEntries.$inferInsert;
