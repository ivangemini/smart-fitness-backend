import { randomUUID } from 'node:crypto';

import {
  createDataAccessExportAuditMetadata,
  type DataAccessExportAuditMetadata,
} from './data-access-export-audit.js';
import type { DataAccessExportPreparationRequest } from './data-access-export-preparation.js';

export type DataAccessExportAuditPersistResult =
  | { status: 'created' }
  | { status: 'replay' }
  | { status: 'conflict'; code: 'idempotency_key_reused' };

export type DataAccessExportAuditPersister = (
  metadata: DataAccessExportAuditMetadata,
) => Promise<DataAccessExportAuditPersistResult>;

export type DataAccessExportAuditIntegrationResult =
  | { status: 'recorded'; replayed: boolean }
  | { status: 'conflict'; code: 'idempotency_key_reused' }
  | { status: 'unavailable'; code: 'audit_unavailable' };

export const recordPreparedDataAccessExport = async (input: {
  userId: string;
  request: DataAccessExportPreparationRequest;
  identityReverifiedAt: Date;
  idempotencyKey?: string | null | undefined;
  persist: DataAccessExportAuditPersister;
  now?: () => Date;
  createRequestReference?: () => string;
}): Promise<DataAccessExportAuditIntegrationResult> => {
  const now = input.now ?? (() => new Date());
  const createRequestReference =
    input.createRequestReference ?? (() => `export-${randomUUID()}`);
  const createdAt = now();
  const metadata = createDataAccessExportAuditMetadata({
    userId: input.userId,
    requestReference: createRequestReference(),
    request: input.request,
    identityReverifiedAt: input.identityReverifiedAt,
    createdAt,
    idempotencyKey: input.idempotencyKey,
  });

  if (!metadata) {
    return { status: 'unavailable', code: 'audit_unavailable' };
  }

  try {
    const result = await input.persist(metadata);
    if (result.status === 'conflict') return result;
    return { status: 'recorded', replayed: result.status === 'replay' };
  } catch {
    return { status: 'unavailable', code: 'audit_unavailable' };
  }
};
