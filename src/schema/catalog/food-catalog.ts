import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from '../common.js';

export const foodCatalog = pgTable(
  'food_catalog',
  {
    ...createSyncColumns(),
    name: varchar('name', { length: 160 }).notNull(),
    brand: varchar('brand', { length: 160 }),
    barcode: varchar('barcode', { length: 64 }),
    servingSize: integer('serving_size').notNull(),
    servingUnit: varchar('serving_unit', { length: 32 }).notNull(),
    calories: integer('calories').notNull(),
    proteinGrams: integer('protein_grams').notNull(),
    carbsGrams: integer('carbs_grams').notNull(),
    fatGrams: integer('fat_grams').notNull(),
    fiberGrams: integer('fiber_grams'),
    ingredients: text('ingredients'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (table) => [
    uniqueIndex('food_catalog_name_unique').on(table.name),
    uniqueIndex('food_catalog_barcode_unique').on(table.barcode),
    index('food_catalog_brand_idx').on(table.brand),
    ...createSyncIndexes('food_catalog', table),
  ],
);

export type FoodCatalogRow = typeof foodCatalog.$inferSelect;
export type NewFoodCatalogRow = typeof foodCatalog.$inferInsert;
