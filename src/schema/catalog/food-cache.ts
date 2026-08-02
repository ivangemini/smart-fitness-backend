import {
  index,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
  boolean,
  timestamp,
} from 'drizzle-orm/pg-core';

export const foodCache = pgTable(
  'food_cache',
  {
    id: uuid('id').primaryKey().notNull(),
    barcode: varchar('barcode', { length: 64 }).notNull(),
    barcodeType: varchar('barcode_type', { length: 16 }).notNull(),
    sourceProvider: varchar('source_provider', { length: 32 }).notNull(),
    sourceId: varchar('source_id', { length: 128 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    brand: varchar('brand', { length: 160 }),
    servingBase: varchar('serving_base', { length: 8 }).notNull(),
    nutrientsPer100g:
      jsonb('nutrients_per_100g').$type<Record<string, unknown>>(),
    nutrientsPer100ml: jsonb('nutrients_per_100ml').$type<
      Record<string, unknown>
    >(),
    servings: jsonb('servings').$type<Record<string, unknown>[]>().notNull(),
    verified: boolean('verified').notNull().default(false),
    attribution: jsonb('attribution').$type<Record<string, unknown>>(),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    imageUrl: text('image_url'),
    confidence: varchar('confidence', { length: 16 }).notNull().default('high'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('food_cache_barcode_unique').on(table.barcode),
    index('food_cache_source_provider_idx').on(table.sourceProvider),
    index('food_cache_updated_at_idx').on(table.updatedAt),
  ],
);

export type FoodCacheRow = typeof foodCache.$inferSelect;
export type NewFoodCacheRow = typeof foodCache.$inferInsert;
