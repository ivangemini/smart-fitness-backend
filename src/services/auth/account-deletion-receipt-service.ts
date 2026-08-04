import { createHash, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

import type { Database } from '../../db/client.js';
import { AppError, isAppError } from '../../lib/errors.js';
import { verifyPassword } from '../../lib/password.js';
import {
  completeAccountDeletionWithReceipt,
  createOrGetAccountDeletionReceipt,
  getAccountDeletionReceipt,
  markAccountDeletionReceiptBlocked,
  markAccountDeletionReceiptPending,
} from '../../repositories/account-deletion-receipt-repository.js';
import { findUserById } from '../../repositories/auth.js';
import type {
  AccountDeletionReceiptBlockerCode,
  AccountDeletionReceiptRow,
} from '../../schema/account-deletion-receipts.js';

export const ACCOUNT_DELETION_RECEIPT_SCHEMA_VERSION = 1 as const;
export const ACCOUNT_DELETION_RECEIPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type AccountDeletionReceiptPublicStatus =
  | 'blocked'
  | 'completed'
  | 'pending';

export type AccountDeletionReceiptStatusDto = {
  schemaVersion: typeof ACCOUNT_DELETION_RECEIPT_SCHEMA_VERSION;
  requestId: string;
  status: AccountDeletionReceiptPublicStatus;
  blockerCode: AccountDeletionReceiptBlockerCode | null;
  expiresAt: string;
  completedAt: string | null;
};

export type AccountDeletionReceiptRequest = {
  userId: string;
  password: string;
  requestId: string;
  statusSecret: string;
};

export type AccountDeletionReceiptStatusRequest = {
  requestId: string;
  statusSecret: string;
};

export type AccountDeletionReceiptServiceOptions = {
  now?: () => Date;
  prepareAccountDeletion?: (userId: string) => Promise<void>;
};

export type AccountDeletionReceiptService = {
  deleteAccount(
    input: AccountDeletionReceiptRequest,
  ): Promise<AccountDeletionReceiptStatusDto>;
  getStatus(
    input: AccountDeletionReceiptStatusRequest,
  ): Promise<AccountDeletionReceiptStatusDto>;
};

const hashStatusSecret = (secret: string): string =>
  createHash('sha256').update(secret, 'utf8').digest('hex');

const secretsMatch = (storedHash: string, secret: string): boolean => {
  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(hashStatusSecret(secret), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

const receiptNotFound = (): AppError =>
  new AppError(
    404,
    'AUTH_ACCOUNT_DELETION_RECEIPT_NOT_FOUND',
    'Account deletion receipt not found',
  );

const receiptExpired = (): AppError =>
  new AppError(
    410,
    'AUTH_ACCOUNT_DELETION_RECEIPT_EXPIRED',
    'Account deletion receipt has expired',
  );

const toPublicStatus = (
  row: AccountDeletionReceiptRow,
): AccountDeletionReceiptPublicStatus =>
  row.status === 'deleting_database' ? 'pending' : row.status;

const toDto = (
  row: AccountDeletionReceiptRow,
): AccountDeletionReceiptStatusDto => ({
  schemaVersion: ACCOUNT_DELETION_RECEIPT_SCHEMA_VERSION,
  requestId: row.requestId,
  status: toPublicStatus(row),
  blockerCode: row.blockerCode,
  expiresAt: row.expiresAt.toISOString(),
  completedAt: row.completedAt?.toISOString() ?? null,
});

const classifyBlocker = (
  error: unknown,
): AccountDeletionReceiptBlockerCode => {
  if (!isAppError(error)) return 'server_cleanup_incomplete';
  switch (error.code) {
    case 'SOCIAL_MEDIA_CLEANUP_LEGAL_HOLD_ACTIVE':
      return 'legal_hold_active';
    case 'SOCIAL_MEDIA_CLEANUP_DELIVERY_UNAVAILABLE':
      return 'delivery_cleanup_incomplete';
    case 'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE':
    case 'SOCIAL_MEDIA_CLEANUP_STALE_STATE':
      return 'private_media_cleanup_incomplete';
    default:
      return 'server_cleanup_incomplete';
  }
};

const requireValidReceipt = (
  row: AccountDeletionReceiptRow | null,
  secret: string,
  now: Date,
): AccountDeletionReceiptRow => {
  if (!row || !secretsMatch(row.statusSecretHash, secret)) {
    throw receiptNotFound();
  }
  if (row.expiresAt.getTime() <= now.getTime()) {
    throw receiptExpired();
  }
  return row;
};

export const createAccountDeletionReceiptService = (
  db: Database,
  options: AccountDeletionReceiptServiceOptions = {},
): AccountDeletionReceiptService => {
  const now = options.now ?? (() => new Date());

  return {
    async deleteAccount(input) {
      const currentTime = now();
      const user = await findUserById(db, input.userId);
      if (!user || user.deletedAt) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (!(await verifyPassword(user.passwordHash, input.password))) {
        throw new AppError(
          401,
          'AUTH_INVALID_CREDENTIALS',
          'Invalid email or password',
        );
      }

      const row = requireValidReceipt(
        await createOrGetAccountDeletionReceipt(db, {
          requestId: input.requestId,
          ownerUserId: input.userId,
          statusSecretHash: hashStatusSecret(input.statusSecret),
          now: currentTime,
          expiresAt: new Date(
            currentTime.getTime() + ACCOUNT_DELETION_RECEIPT_TTL_MS,
          ),
        }),
        input.statusSecret,
        currentTime,
      );

      if (row.status === 'completed') return toDto(row);
      if (row.ownerUserId !== input.userId) throw receiptNotFound();

      const pending = await markAccountDeletionReceiptPending(
        db,
        input.requestId,
        input.userId,
        currentTime,
      );
      if (!pending) throw receiptNotFound();

      try {
        await options.prepareAccountDeletion?.(input.userId);
      } catch (error) {
        await markAccountDeletionReceiptBlocked(
          db,
          input.requestId,
          input.userId,
          classifyBlocker(error),
          now(),
        );
        throw error;
      }

      try {
        return toDto(
          await completeAccountDeletionWithReceipt(db, {
            requestId: input.requestId,
            ownerUserId: input.userId,
            now: now(),
          }),
        );
      } catch (error) {
        await markAccountDeletionReceiptBlocked(
          db,
          input.requestId,
          input.userId,
          'database_deletion_incomplete',
          now(),
        );
        if (isAppError(error)) throw error;
        throw new AppError(
          503,
          'AUTH_ACCOUNT_DELETION_INCOMPLETE',
          'Account deletion did not complete',
        );
      }
    },

    async getStatus(input) {
      return toDto(
        requireValidReceipt(
          await getAccountDeletionReceipt(db, input.requestId),
          input.statusSecret,
          now(),
        ),
      );
    },
  };
};
