import {
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './users.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from './common.js';

export const devices = pgTable(
  'devices',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceName: varchar('device_name', { length: 160 }).notNull(),
    platform: varchar('platform', { length: 32 }).notNull(),
    appVersion: varchar('app_version', { length: 64 }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('devices_user_device_unique').on(
      table.userId,
      table.deviceName,
      table.platform,
    ),
    createUserIndex('devices', table),
    ...createSyncIndexes('devices', table),
  ],
);

export type DeviceRow = typeof devices.$inferSelect;
export type NewDeviceRow = typeof devices.$inferInsert;
