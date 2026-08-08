import { sql } from 'drizzle-orm';

import type { RepositoryDb } from '../db/repository.js';
import { BaseRepository } from './base.js';

export type DataAccessExportRepositorySnapshotMode =
  | 'managed'
  | 'existing_snapshot';

export type DataAccessExportRepositoryOptions = {
  snapshotMode?: DataAccessExportRepositorySnapshotMode;
};

export abstract class DataAccessExportRepositoryBase extends BaseRepository {
  private readonly snapshotMode: DataAccessExportRepositorySnapshotMode;

  constructor(
    db: RepositoryDb,
    options: DataAccessExportRepositoryOptions = {},
  ) {
    super(db);
    this.snapshotMode = options.snapshotMode ?? 'managed';
  }

  protected async inDataAccessExportSnapshot<T>(
    operation: (db: RepositoryDb) => Promise<T>,
  ): Promise<T> {
    if (this.snapshotMode === 'existing_snapshot') {
      return operation(this.db);
    }

    return this.db.transaction(async (transaction: unknown) => {
      const snapshotDb = transaction as RepositoryDb;
      await snapshotDb.execute(
        sql`set transaction isolation level repeatable read read only`,
      );
      return operation(snapshotDb);
    });
  }
}
