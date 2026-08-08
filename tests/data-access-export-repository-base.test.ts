import { describe, expect, it, vi } from 'vitest';

import type { RepositoryDb } from '../src/db/repository.js';
import { DataAccessExportRepositoryBase } from '../src/repositories/data-access-export-repository-base.js';

class TestExportRepository extends DataAccessExportRepositoryBase {
  run<T>(operation: (db: RepositoryDb) => Promise<T>): Promise<T> {
    return this.inDataAccessExportSnapshot(operation);
  }
}

const createDb = () => {
  const transactionDb = {
    execute: vi.fn(async () => undefined),
  } as unknown as RepositoryDb;
  const db = {
    transaction: vi.fn(
      async (operation: (db: RepositoryDb) => Promise<unknown>) =>
        operation(transactionDb),
    ),
  } as unknown as RepositoryDb;
  return { db, transactionDb };
};

describe('data-access export repository snapshot base', () => {
  it('opens and configures a repeatable-read read-only snapshot by default', async () => {
    const { db, transactionDb } = createDb();
    const repository = new TestExportRepository(db);
    const operation = vi.fn(async () => 'ok');

    await expect(repository.run(operation)).resolves.toBe('ok');

    expect(db.transaction).toHaveBeenCalledOnce();
    expect(transactionDb.execute).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledWith(transactionDb);
  });

  it('reuses an already-established snapshot without opening or reconfiguring a transaction', async () => {
    const { db } = createDb();
    const repository = new TestExportRepository(db, {
      snapshotMode: 'existing_snapshot',
    });
    const operation = vi.fn(async () => 'ok');

    await expect(repository.run(operation)).resolves.toBe('ok');

    expect(db.transaction).not.toHaveBeenCalled();
    expect(operation).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledWith(db);
  });
});
