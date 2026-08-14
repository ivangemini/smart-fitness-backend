import type { RepositoryDb } from '../../db/repository.js';
import {
  createPushDeviceRegistrationStore,
  type PushDeviceRegistrationStore,
} from '../../modules/push-delivery/registration-store.js';
import { revokeSession } from '../../repositories/auth.js';

export type LogoutDeviceInput = {
  userId: string;
  deviceId: string;
  sessionId: string;
};

export type LogoutDeviceService = {
  logout(input: LogoutDeviceInput): Promise<void>;
};

type LogoutDeviceServiceDependencies = {
  createPushStore(
    db: RepositoryDb,
  ): Pick<PushDeviceRegistrationStore, 'invalidate'>;
  revokeSession(db: RepositoryDb, sessionId: string): Promise<unknown>;
};

const DEFAULT_DEPENDENCIES: LogoutDeviceServiceDependencies = {
  createPushStore: createPushDeviceRegistrationStore,
  revokeSession,
};

export const createLogoutDeviceService = (
  db: RepositoryDb,
  dependencies: LogoutDeviceServiceDependencies = DEFAULT_DEPENDENCIES,
): LogoutDeviceService => ({
  async logout({ userId, deviceId, sessionId }) {
    await db.transaction(async (tx) => {
      await dependencies.createPushStore(tx).invalidate(userId, deviceId);
      await dependencies.revokeSession(tx, sessionId);
    });
  },
});
