export type SyncOperationType = 'upsert' | 'delete';

export type SyncOperationInput = {
  entityType: string;
  entityId: string;
  operationType: SyncOperationType;
  baseRevision: number;
  idempotencyKey: string;
  payload?: Record<string, unknown>;
};

export type SyncOperationDto = {
  id: string;
  entityType: string;
  entityId: string;
  operationType: SyncOperationType;
  status: 'applied' | 'conflict';
  baseRevision: number | null;
  revision: number;
  idempotencyKey: string;
  payload: Record<string, unknown> | null;
  error: Record<string, unknown> | null;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ConflictRecord = {
  id: string;
  userId: string;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  conflictType: string;
  status: string;
  baseRevision: number | null;
  localRevision: number | null;
  remoteRevision: number | null;
  localPayload: Record<string, unknown> | null;
  remotePayload: Record<string, unknown> | null;
  resolvedPayload: Record<string, unknown> | null;
  resolutionStrategy: string | null;
  reason: string | null;
  detectedAt: string;
  resolvedAt: string | null;
  revision: number;
};

export type SyncPushInput = {
  deviceId: string;
  clientRevision: number;
  operations: SyncOperationInput[];
};

export type SyncPullInput = {
  deviceId: string;
  clientRevision: number;
};

export type SyncPushResult = {
  revision: number;
  appliedOperations: SyncOperationDto[];
  conflicts: ConflictRecord[];
  duplicateIdempotencyKeys: string[];
  serverTimestamp: string;
};

export type SyncPullResult = {
  revision: number;
  changedEntities: SyncOperationDto[];
  deletedEntities: Array<
    Pick<
      SyncOperationDto,
      | 'id'
      | 'entityType'
      | 'entityId'
      | 'revision'
      | 'idempotencyKey'
      | 'appliedAt'
    >
  >;
  conflicts: ConflictRecord[];
  metadata: {
    deviceId: string;
    clientRevision: number;
    lastSuccessfulSync: string | null;
    pendingConflicts: number;
  };
  serverTimestamp: string;
};

export type SyncStatusResult = {
  serverRevision: number;
  pendingConflicts: number;
  lastSuccessfulSync: string | null;
  serverTimestamp: string;
};

export const toSyncRevision = (
  value: number | bigint | null | undefined,
): number | null => {
  if (value === null || value === undefined) {
    return null;
  }

  return typeof value === 'bigint' ? Number(value) : value;
};
