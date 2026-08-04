import { and, asc, eq, inArray, lte } from 'drizzle-orm';

import type { RepositoryDb } from '../db/repository.js';
import {
  accountDeletionReceipts,
  type AccountDeletionReceiptBlockerCode,
  type AccountDeletionReceiptRow,
} from '../schema/account-deletion-receipts.js';
import { users } from '../schema/users.js';

export type CreateAccountDeletionReceiptInput = {
  requestId: string;
  ownerUserId: string;
  statusSecretHash: string;
  now: Date;
  expiresAt: Date;
};

export const getAccountDeletionReceipt = async (
  db: RepositoryDb,
  requestId: string,
): Promise<AccountDeletionReceiptRow | null> => {
  const [row] = await db
    .select()
    .from(accountDeletionReceipts)
    .where(eq(accountDeletionReceipts.requestId, requestId))
    .limit(1);
  return row ?? null;
};

export const createOrGetAccountDeletionReceipt = async (
  db: RepositoryDb,
  input: CreateAccountDeletionReceiptInput,
): Promise<AccountDeletionReceiptRow> => {
  const [created] = await db
    .insert(accountDeletionReceipts)
    .values({
      requestId: input.requestId,
      ownerUserId: input.ownerUserId,
      statusSecretHash: input.statusSecretHash,
      status: 'pending',
      blockerCode: null,
      createdAt: input.now,
      updatedAt: input.now,
      expiresAt: input.expiresAt,
      completedAt: null,
    })
    .onConflictDoNothing({ target: accountDeletionReceipts.requestId })
    .returning();
  if (created) return created;

  const existing = await getAccountDeletionReceipt(db, input.requestId);
  if (!existing) {
    throw new Error('Account deletion receipt creation failed');
  }
  return existing;
};

export const markAccountDeletionReceiptPending = async (
  db: RepositoryDb,
  requestId: string,
  ownerUserId: string,
  now: Date,
): Promise<AccountDeletionReceiptRow | null> => {
  const [row] = await db
    .update(accountDeletionReceipts)
    .set({ status: 'pending', blockerCode: null, updatedAt: now })
    .where(
      and(
        eq(accountDeletionReceipts.requestId, requestId),
        eq(accountDeletionReceipts.ownerUserId, ownerUserId),
        inArray(accountDeletionReceipts.status, ['pending', 'blocked']),
      ),
    )
    .returning();
  return row ?? null;
};

export const markAccountDeletionReceiptBlocked = async (
  db: RepositoryDb,
  requestId: string,
  ownerUserId: string,
  blockerCode: AccountDeletionReceiptBlockerCode,
  now: Date,
): Promise<AccountDeletionReceiptRow | null> => {
  const [row] = await db
    .update(accountDeletionReceipts)
    .set({ status: 'blocked', blockerCode, updatedAt: now })
    .where(
      and(
        eq(accountDeletionReceipts.requestId, requestId),
        eq(accountDeletionReceipts.ownerUserId, ownerUserId),
        inArray(accountDeletionReceipts.status, [
          'pending',
          'blocked',
          'deleting_database',
        ]),
      ),
    )
    .returning();
  return row ?? null;
};

export type PurgeExpiredAccountDeletionReceiptsInput = {
  now: Date;
  limit: number;
};

export const purgeExpiredAccountDeletionReceipts = async (
  db: RepositoryDb,
  input: PurgeExpiredAccountDeletionReceiptsInput,
): Promise<number> =>
  db.transaction(async (tx) => {
    const candidates = await tx
      .select({ requestId: accountDeletionReceipts.requestId })
      .from(accountDeletionReceipts)
      .where(lte(accountDeletionReceipts.expiresAt, input.now))
      .orderBy(
        asc(accountDeletionReceipts.expiresAt),
        asc(accountDeletionReceipts.requestId),
      )
      .limit(input.limit);
    if (candidates.length === 0) return 0;

    const deleted = await tx
      .delete(accountDeletionReceipts)
      .where(
        and(
          inArray(
            accountDeletionReceipts.requestId,
            candidates.map(({ requestId }) => requestId),
          ),
          lte(accountDeletionReceipts.expiresAt, input.now),
        ),
      )
      .returning({ requestId: accountDeletionReceipts.requestId });
    return deleted.length;
  });

export type CompleteAccountDeletionInput = {
  requestId: string;
  ownerUserId: string;
  now: Date;
};

export const completeAccountDeletionWithReceipt = async (
  db: RepositoryDb,
  input: CompleteAccountDeletionInput,
): Promise<AccountDeletionReceiptRow> =>
  db.transaction(async (tx) => {
    const [transitioned] = await tx
      .update(accountDeletionReceipts)
      .set({
        status: 'deleting_database',
        blockerCode: null,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(accountDeletionReceipts.requestId, input.requestId),
          eq(accountDeletionReceipts.ownerUserId, input.ownerUserId),
          inArray(accountDeletionReceipts.status, ['pending', 'blocked']),
        ),
      )
      .returning();

    if (!transitioned) {
      const existing = await getAccountDeletionReceipt(tx, input.requestId);
      if (existing?.status === 'completed') return existing;
      throw new Error('Account deletion receipt is not ready for deletion');
    }

    const [deletedUser] = await tx
      .delete(users)
      .where(eq(users.id, input.ownerUserId))
      .returning({ id: users.id });
    if (!deletedUser) {
      throw new Error('Account deletion user no longer exists');
    }

    const [completed] = await tx
      .update(accountDeletionReceipts)
      .set({
        ownerUserId: null,
        status: 'completed',
        blockerCode: null,
        updatedAt: input.now,
        completedAt: input.now,
      })
      .where(eq(accountDeletionReceipts.requestId, input.requestId))
      .returning();
    if (!completed) {
      throw new Error('Account deletion receipt completion failed');
    }
    return completed;
  });
