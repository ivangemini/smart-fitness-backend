import { describe, expect, it, vi } from 'vitest';

import type { RepositoryDb } from '../../db/repository.js';
import type { SessionRow } from '../../schema/sessions.js';
import { createSessionRevocationService } from './session-revocation-service.js';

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

const session = (overrides: Partial<SessionRow> = {}): SessionRow =>
  ({
    id: 'session-2',
    userId: 'user-1',
    deviceId: 'device-2',
    refreshTokenHash: 'refresh-hash',
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    revokedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    revision: 1n,
    ...overrides,
  }) as SessionRow;

describe('createSessionRevocationService', () => {
  it('revokes a remote session and invalidates that session device in one transaction', async () => {
    const { db, tx, transaction } = transactionDb();
    const target = session();
    const findSession = vi.fn(async () => target);
    const revokeSession = vi.fn(async () => target);
    const invalidate = vi.fn(async () => true);
    const createPushStore = vi.fn(() => ({ invalidate }));

    await createSessionRevocationService(db, {
      createPushStore,
      findSession,
      revokeSession,
      revokeOtherSessions: vi.fn(async () => []),
    }).revokeSession({
      userId: target.userId,
      sessionId: target.id,
    });

    expect(transaction).toHaveBeenCalledOnce();
    expect(findSession).toHaveBeenCalledWith(tx, target.id);
    expect(revokeSession).toHaveBeenCalledWith(tx, target.id);
    expect(createPushStore).toHaveBeenCalledWith(tx);
    expect(invalidate).toHaveBeenCalledWith(target.userId, target.deviceId);
  });

  it('preserves the ownership-safe not-found boundary before cleanup', async () => {
    const { db } = transactionDb();
    const target = session({ userId: 'another-user' });
    const revokeSession = vi.fn(async () => target);
    const invalidate = vi.fn(async () => true);

    await expect(
      createSessionRevocationService(db, {
        createPushStore: () => ({ invalidate }),
        findSession: vi.fn(async () => target),
        revokeSession,
        revokeOtherSessions: vi.fn(async () => []),
      }).revokeSession({
        userId: 'user-1',
        sessionId: target.id,
      }),
    ).rejects.toThrow('Session not found');

    expect(revokeSession).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('revokes other sessions in one set operation and invalidates only returned devices', async () => {
    const { db, tx, transaction } = transactionDb();
    const revokeOtherSessions = vi.fn(async () => [
      { id: 'session-2', deviceId: 'device-2' },
      { id: 'session-3', deviceId: 'device-3' },
    ]);
    const invalidate = vi.fn(async () => true);
    const createPushStore = vi.fn(() => ({ invalidate }));

    const revokedCount = await createSessionRevocationService(db, {
      createPushStore,
      findSession: vi.fn(async () => null),
      revokeSession: vi.fn(async () => null),
      revokeOtherSessions,
    }).revokeOtherSessions({
      userId: 'user-1',
      currentSessionId: 'session-1',
    });

    expect(transaction).toHaveBeenCalledOnce();
    expect(revokeOtherSessions).toHaveBeenCalledWith(tx, 'user-1', 'session-1');
    expect(createPushStore).toHaveBeenCalledWith(tx);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith('user-1', 'device-2');
    expect(invalidate).toHaveBeenCalledWith('user-1', 'device-3');
    expect(invalidate).not.toHaveBeenCalledWith('user-1', 'device-1');
    expect(revokedCount).toBe(2);
  });

  it('propagates registration cleanup failure so the database transaction can roll back', async () => {
    const { db } = transactionDb();
    const failure = new Error('registration_cleanup_failed');
    const invalidate = vi.fn(async () => {
      throw failure;
    });

    await expect(
      createSessionRevocationService(db, {
        createPushStore: () => ({ invalidate }),
        findSession: vi.fn(async () => null),
        revokeSession: vi.fn(async () => null),
        revokeOtherSessions: vi.fn(async () => [
          { id: 'session-2', deviceId: 'device-2' },
        ]),
      }).revokeOtherSessions({
        userId: 'user-1',
        currentSessionId: 'session-1',
      }),
    ).rejects.toBe(failure);
  });
});
