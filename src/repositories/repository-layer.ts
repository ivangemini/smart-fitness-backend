import type { RepositoryDb } from '../db/repository.js';

import { DeviceRepository } from './device-repository.js';
import { SessionRepository } from './session-repository.js';
import { UserRepository } from './user-repository.js';

export class RepositoryLayer {
  readonly users: UserRepository;

  readonly devices: DeviceRepository;

  readonly sessions: SessionRepository;

  constructor(readonly db: RepositoryDb) {
    this.users = new UserRepository(db);
    this.devices = new DeviceRepository(db);
    this.sessions = new SessionRepository(db);
  }

  async runInTransaction<T>(operation: (repositories: RepositoryLayer) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx: RepositoryDb) => operation(new RepositoryLayer(tx)));
  }
}

export const createRepositoryLayer = (db: RepositoryDb): RepositoryLayer => new RepositoryLayer(db);
