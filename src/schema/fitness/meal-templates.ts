import {
  index,
  integer,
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

export const mealTemplates = pgTable(
  'meal_templates',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 160 }).notNull(),
    itemCount: integer('item_count').notNull(),
    templateData: jsonb('template_data')
      .$type<Record<string, unknown>>()
      .notNull(),
  },
  (table) => [
    uniqueIndex('meal_templates_user_id_id_unique').on(table.userId, table.id),
    createUserIndex('meal_templates', table),
    index('meal_templates_name_idx').on(table.name),
    ...createSyncIndexes('meal_templates', table),
  ],
);

export type MealTemplateRow = typeof mealTemplates.$inferSelect;
export type NewMealTemplateRow = typeof mealTemplates.$inferInsert;
