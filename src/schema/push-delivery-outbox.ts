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

import { users } from './users.js';

export const PUSH_DELIVERY_OUTBOX_STATUSES = [
  'pending',
  'retryable',
  'claimed',
  'delivered',
  'terminal',
] as const;
export type PushDeliveryOutboxStatus =
  (typeof PUSH_DELIVERY_OUTBOX_STATUSES)[number];

export const pushDeliveryOutbox = pgTable(
  'push_delivery_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: varchar('device_id', { length: 160 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 200 }).notNull(),
    title: varchar('title', { length: 240 }).notNull(),
    body: varchar('body', { length: 2000 }).notNull(),
    destination: varchar('destination', { length: 512 }),
    status: varchar('status', { length: 16 })
      .$type<PushDeliveryOutboxStatus>()
      .notNull()
      .default('pending'),
    attemptCount: integer('attempt_count').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    claimToken: uuid('claim_token'),
    claimLeaseExpiresAt: timestamp('claim_lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    providerMessageId: varchar('provider_message_id', { length: 256 }),
    lastErrorCode: varchar('last_error_code', { length: 80 }),
    deliveredAt: timestamp('delivered_at', {
      withTimezone: true,
      mode: 'date',
    }),
    terminalAt: timestamp('terminal_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('push_delivery_outbox_user_device_key_unique').on(
      table.userId,
      table.deviceId,
      table.idempotencyKey,
    ),
    index('push_delivery_outbox_claimable_idx').on(
      table.status,
      table.nextAttemptAt,
      table.id,
    ),
    index('push_delivery_outbox_lease_idx').on(
      table.status,
      table.claimLeaseExpiresAt,
      table.id,
    ),
    index('push_delivery_outbox_user_created_idx').on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    check(
      'push_delivery_outbox_status_check',
      sql`${table.status} in ('pending', 'retryable', 'claimed', 'delivered', 'terminal')`,
    ),
    check(
      'push_delivery_outbox_attempt_check',
      sql`${table.attemptCount} between 0 and 100`,
    ),
    check(
      'push_delivery_outbox_error_code_check',
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^[a-z0-9_]{1,80}$'`,
    ),
    check(
      'push_delivery_outbox_lifecycle_check',
      sql`(
        ${table.status} in ('pending', 'retryable')
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.deliveredAt} is null
        and ${table.terminalAt} is null
      ) or (
        ${table.status} = 'claimed'
        and ${table.claimToken} is not null
        and ${table.claimLeaseExpiresAt} is not null
        and ${table.deliveredAt} is null
        and ${table.terminalAt} is null
      ) or (
        ${table.status} = 'delivered'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.deliveredAt} is not null
        and ${table.terminalAt} is null
        and ${table.lastErrorCode} is null
      ) or (
        ${table.status} = 'terminal'
        and ${table.claimToken} is null
        and ${table.claimLeaseExpiresAt} is null
        and ${table.deliveredAt} is null
        and ${table.terminalAt} is not null
      )`,
    ),
  ],
);

export type PushDeliveryOutboxRow = typeof pushDeliveryOutbox.$inferSelect;
export type NewPushDeliveryOutboxRow = typeof pushDeliveryOutbox.$inferInsert;
