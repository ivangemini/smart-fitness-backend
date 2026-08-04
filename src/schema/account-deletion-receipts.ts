import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const ACCOUNT_DELETION_RECEIPT_STATUSES = [
  'pending',
  'blocked',
  'deleting_database',
  'completed',
] as const;

export type AccountDeletionReceiptStatus =
  (typeof ACCOUNT_DELETION_RECEIPT_STATUSES)[number];

export const accountDeletionReceipts = pgTable(
  'account_deletion_receipts',
  {
    requestId: uuid('request_id').primaryKey(),
    ownerUserId: uuid('owner_user_id'),
    statusSecretHash: varchar('status_secret_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 32 })
      .$type<AccountDeletionReceiptStatus>()
      .notNull()
      .default('pending'),
    blockerCode: varchar('blocker_code', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    check(
      'account_deletion_receipts_status_check',
      sql`${table.status} in ('pending', 'blocked', 'deleting_database', 'completed')`,
    ),
    check(
      'account_deletion_receipts_owner_state_check',
      sql`(${table.status} = 'completed' and ${table.ownerUserId} is null) or (${table.status} <> 'completed' and ${table.ownerUserId} is not null)`,
    ),
    index('account_deletion_receipts_owner_status_idx').on(
      table.ownerUserId,
      table.status,
    ),
    index('account_deletion_receipts_expires_at_idx').on(table.expiresAt),
  ],
);

export type AccountDeletionReceiptRow =
  typeof accountDeletionReceipts.$inferSelect;
export type NewAccountDeletionReceiptRow =
  typeof accountDeletionReceipts.$inferInsert;
