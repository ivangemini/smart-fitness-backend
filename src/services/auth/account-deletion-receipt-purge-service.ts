import type { Database } from '../../db/client.js';
import { purgeExpiredAccountDeletionReceipts } from '../../repositories/account-deletion-receipt-repository.js';

export const ACCOUNT_DELETION_RECEIPT_PURGE_MAX_BATCH_SIZE = 100 as const;

export type AccountDeletionReceiptPurgeServiceOptions = {
  now?: () => Date;
};

export type AccountDeletionReceiptPurgeService = {
  purgeExpired(limit: number): Promise<number>;
};

const validateLimit = (limit: number): void => {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > ACCOUNT_DELETION_RECEIPT_PURGE_MAX_BATCH_SIZE
  ) {
    throw new Error('Account deletion receipt purge limit is invalid');
  }
};

export const createAccountDeletionReceiptPurgeService = (
  db: Database,
  options: AccountDeletionReceiptPurgeServiceOptions = {},
): AccountDeletionReceiptPurgeService => {
  const now = options.now ?? (() => new Date());

  return {
    async purgeExpired(limit) {
      validateLimit(limit);
      return purgeExpiredAccountDeletionReceipts(db, {
        now: now(),
        limit,
      });
    },
  };
};
