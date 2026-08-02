import { pgTable, uniqueIndex, varchar, text } from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from './common.js';

export const users = pgTable(
  'users',
  {
    ...createSyncColumns(),
    email: varchar('email', { length: 320 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: varchar('display_name', { length: 160 }),
    avatarUrl: text('avatar_url'),
  },
  (table) => [
    uniqueIndex('users_email_unique').on(table.email),
    ...createSyncIndexes('users', table),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
