import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';

export const dataAccessExportAttemptLimits = pgTable(
  'data_access_export_attempt_limits',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    policyKey: varchar('policy_key', { length: 64 }).notNull(),
    windowSeconds: integer('window_seconds').notNull(),
    windowStartedAt: timestamp('window_started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    requestCount: integer('request_count').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('data_access_export_attempt_limits_user_policy_unique').on(
      table.userId,
      table.policyKey,
    ),
    index('data_access_export_attempt_limits_updated_idx').on(table.updatedAt),
    check(
      'data_access_export_attempt_limits_policy_key_check',
      sql`char_length(btrim(${table.policyKey})) between 1 and 64`,
    ),
    check(
      'data_access_export_attempt_limits_window_seconds_check',
      sql`${table.windowSeconds} between 1 and 86400`,
    ),
    check(
      'data_access_export_attempt_limits_request_count_check',
      sql`${table.requestCount} >= 1`,
    ),
  ],
);

export type DataAccessExportAttemptLimitRow =
  typeof dataAccessExportAttemptLimits.$inferSelect;
