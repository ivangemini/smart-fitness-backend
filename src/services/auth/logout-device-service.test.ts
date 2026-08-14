import { describe, expect, it, vi } from 'vitest';

import type { RepositoryDb } from '../../db/repository.js';
import { createLogoutDeviceService } from './logout-device-service.js';

const input = {
  userId: 'user-1',
  deviceId: 'device-1',
  sessionId: 'session-1',
};

const transactionDb = () => {
  const tx = {} as RepositoryDb;
  const transaction = vi.fn(
    async (work: (value: RepositoryDb) => Promise<unknown>) => work(tx),
  );
  return {
    db: { transaction } as unknown as RepositoryDb,
    tx,
    transaction,
  };
};

describe('createLogoutDeviceService', () => {
  it('invalidates the authenticated device registration and revokes the session in one transaction', async () => {
    const { db, tx, transaction } = transactionDb();
    const invalidate = vi.fn(async () => true);
    const revoke = vi.fn(async () => undefined);
    const createPushStore = vi.fn(() => ({ invalidate }));

    await createLogoutDeviceService(db, {
      createPushStore,
      revokeSession: revoke,
    }).logout(input);

    expect(transaction).toHaveBeenCalledOnce();
    expect(createPushStore).toHaveBeenCalledWith(tx);
    expect(invalidate).toHaveBeenCalledWith(input.userId, input.deviceId);
    expect(revoke).toHaveBeenCalledWith(tx, input.sessionId);

    const invalidateOrder = invalidate.mock.invocationCallOrder[0];
    const revokeOrder = revoke.mock.invocationCallOrder[0];
    expect(invalidateOrder).toBeDefined();
    expect(revokeOrder).toBeDefined();
    if (invalidateOrder === undefined || revokeOrder === undefined) {
      throw new Error('expected logout cleanup calls');
    }
    expect(invalidateOrder).toBeLessThan(revokeOrder);
  });

  it('does not revoke the session when registration invalidation fails', async () => {
    const { db } = transactionDb();
    const failure = new Error('registration_cleanup_failed');
    const invalidate = vi.fn(async () => {
      throw failure;
    });
    const revoke = vi.fn(async () => undefined);

    await expect(
      createLogoutDeviceService(db, {
        createPushStore: () => ({ invalidate }),
        revokeSession: revoke,
      }).logout(input),
    ).rejects.toBe(failure);

    expect(revoke).not.toHaveBeenCalled();
  });
});
