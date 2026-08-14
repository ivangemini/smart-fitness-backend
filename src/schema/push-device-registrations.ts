import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const pushDeviceRegistrations = pgTable(
  'push_device_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: varchar('device_id', { length: 160 }).notNull(),
    platform: varchar('platform', { length: 16 }).notNull(),
    provider: varchar('provider', { length: 16 }).notNull(),
    token: varchar('token', { length: 4096 }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    invalidatedAt: timestamp('invalidated_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('push_device_registrations_user_device_unique').on(
      table.userId,
      table.deviceId,
    ),
    uniqueIndex('push_device_registrations_provider_token_unique')
      .on(table.provider, table.token)
      .where(sql`${table.invalidatedAt} is null`),
    index('push_device_registrations_user_active_idx').on(
      table.userId,
      table.invalidatedAt,
    ),
  ],
);

export type PushDeviceRegistrationRow =
  typeof pushDeviceRegistrations.$inferSelect;
export type NewPushDeviceRegistrationRow =
  typeof pushDeviceRegistrations.$inferInsert;
