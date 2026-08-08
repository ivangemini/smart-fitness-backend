import type { Database } from '../../db/client.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { createPostgresDataAccessExportAttemptGuard } from '../../privacy/data-access-export-attempt-limiter.js';
import { createPreparedDataAccessExportConvergenceRuntime } from '../../privacy/data-access-export-generation-runtime.js';
import type { DataAccessExportRouteOptions } from './data-access-export-routes.js';

export type DataAccessExportRouteOptionsCompositionInput = {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number;
};

export const createDataAccessExportRouteOptions = (
  input: DataAccessExportRouteOptionsCompositionInput,
): DataAccessExportRouteOptions => ({
  consumeAttempt: createPostgresDataAccessExportAttemptGuard(
    input.db,
    input.now ? { now: input.now } : {},
  ),
  convergePreparedExport: createPreparedDataAccessExportConvergenceRuntime({
    db: input.db,
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.retentionMs !== undefined
      ? { retentionMs: input.retentionMs }
      : {}),
  }),
});
