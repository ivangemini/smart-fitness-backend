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

export const ACCOUNT_DELETION_RECEIPT_BLOCKER_CODES = [
  'database_deletion_incomplete',
  'delivery_cleanup_incomplete',
  'legal_hold_active',
  'private_media_cleanup_incomplete',
  'server_cleanup_incomplete',
] as const;

export type AccountDeletionReceiptBlockerCode =
  (typeof ACCOUNT_DELETION_RECEIPT_BLOCKER_CODES)[number];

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
    blockerCode: varchar('blocker_code', {
      length: 64,
    }).$type<AccountDeletionReceiptBlockerCode>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    check(
      'account_deletion_receipts_status_check',
      sql`${table.status} in ('pending', 'blocked', 'deleting_database', 'completed')`,
    ),
    check(
      'account_deletion_receipts_blocker_check',
      sql`${table.blockerCode} is null or ${table.blockerCode} in ('database_deletion_incomplete', 'delivery_cleanup_incomplete', 'legal_hold_active', 'private_media_cleanup_incomplete', 'server_cleanup_incomplete')`,
    ),
    check(
      'account_deletion_receipts_owner_state_check',
      sql`(${table.status} = 'completed' and ${table.ownerUserId} is null and ${table.completedAt} is not null) or (${table.status} <> 'completed' and ${table.ownerUserId} is not null and ${table.completedAt} is null)`,
    ),
    check(
      'account_deletion_receipts_blocked_state_check',
      sql`(${table.status} = 'blocked' and ${table.blockerCode} is not null) or (${table.status} <> 'blocked' and ${table.blockerCode} is null)`,
    ),
    check(
      'account_deletion_receipts_expiry_check',
      sql`${table.expiresAt} > ${table.createdAt}`,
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
