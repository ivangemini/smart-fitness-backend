import { and, eq, isNull, ne, sql } from 'drizzle-orm';

import type { RepositoryDb } from '../../db/repository.js';
import { AppError } from '../../lib/errors.js';
import {
  createPushDeviceRegistrationStore,
  type PushDeviceRegistrationStore,
} from '../../modules/push-delivery/registration-store.js';
import {
  findSessionById,
  revokeSession as revokeSessionRepository,
} from '../../repositories/auth.js';
import { sessions, type SessionRow } from '../../schema/sessions.js';

export type RevokeRemoteSessionInput = {
  userId: string;
  sessionId: string;
};

export type RevokeOtherSessionsInput = {
  userId: string;
  currentSessionId: string;
};

export type RevokedSessionDevice = {
  id: string;
  deviceId: string;
};

export type SessionRevocationService = {
  revokeSession(input: RevokeRemoteSessionInput): Promise<void>;
  revokeOtherSessions(input: RevokeOtherSessionsInput): Promise<number>;
};

export type SessionRevocationServiceDependencies = {
  createPushStore(
    db: RepositoryDb,
  ): Pick<PushDeviceRegistrationStore, 'invalidate'>;
  findSession(db: RepositoryDb, sessionId: string): Promise<SessionRow | null>;
  revokeSession(
    db: RepositoryDb,
    sessionId: string,
  ): Promise<SessionRow | null>;
  revokeOtherSessions(
    db: RepositoryDb,
    userId: string,
    currentSessionId: string,
  ): Promise<RevokedSessionDevice[]>;
};

const revokeOtherSessionDevices = async (
  db: RepositoryDb,
  userId: string,
  currentSessionId: string,
): Promise<RevokedSessionDevice[]> => {
  const now = new Date();
  return db
    .update(sessions)
    .set({
      revokedAt: now,
      updatedAt: now,
      revision: sql`${sessions.revision} + 1`,
    })
    .where(
      and(
        eq(sessions.userId, userId),
        ne(sessions.id, currentSessionId),
        isNull(sessions.deletedAt),
        isNull(sessions.revokedAt),
      ),
    )
    .returning({
      id: sessions.id,
      deviceId: sessions.deviceId,
    });
};

const DEFAULT_DEPENDENCIES: SessionRevocationServiceDependencies = {
  createPushStore: createPushDeviceRegistrationStore,
  findSession: findSessionById,
  revokeSession: revokeSessionRepository,
  revokeOtherSessions: revokeOtherSessionDevices,
};

const sessionNotFound = (): AppError =>
  new AppError(404, 'AUTH_SESSION_NOT_FOUND', 'Session not found');

export const createSessionRevocationService = (
  db: RepositoryDb,
  dependencies: SessionRevocationServiceDependencies = DEFAULT_DEPENDENCIES,
): SessionRevocationService => ({
  async revokeSession({ userId, sessionId }) {
    await db.transaction(async (tx) => {
      const target = await dependencies.findSession(tx, sessionId);
      if (!target || target.userId !== userId || target.deletedAt) {
        throw sessionNotFound();
      }

      const revoked = await dependencies.revokeSession(tx, sessionId);
      if (!revoked || revoked.userId !== userId || revoked.deletedAt) {
        throw sessionNotFound();
      }

      await dependencies
        .createPushStore(tx)
        .invalidate(userId, revoked.deviceId);
    });
  },

  async revokeOtherSessions({ userId, currentSessionId }) {
    return db.transaction(async (tx) => {
      const revoked = await dependencies.revokeOtherSessions(
        tx,
        userId,
        currentSessionId,
      );
      const pushStore = dependencies.createPushStore(tx);

      for (const deviceId of new Set(
        revoked.map((record) => record.deviceId),
      )) {
        await pushStore.invalidate(userId, deviceId);
      }

      return revoked.length;
    });
  },
});
