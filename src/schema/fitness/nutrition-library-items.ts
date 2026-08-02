import {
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

export const nutritionLibraryItems = pgTable(
  'nutrition_library_items',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    libraryId: varchar('library_id', { length: 512 }).notNull(),
    kind: varchar('kind', { length: 32 }).notNull(),
    name: varchar('name', { length: 240 }).notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    uniqueIndex('nutrition_library_items_user_library_unique').on(
      table.userId,
      table.libraryId,
    ),
    createUserIndex('nutrition_library_items', table),
    index('nutrition_library_items_kind_idx').on(table.kind),
    ...createSyncIndexes('nutrition_library_items', table),
  ],
);

export type NutritionLibraryItemRow = typeof nutritionLibraryItems.$inferSelect;
export type NewNutritionLibraryItemRow =
  typeof nutritionLibraryItems.$inferInsert;
