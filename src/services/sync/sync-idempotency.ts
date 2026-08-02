import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([key, entryValue]) =>
        `${JSON.stringify(key)}:${stableStringify(entryValue)}`,
    )
    .join(',')}}`;
};

export const isEquivalentSyncReplay = (
  existing: SyncOperationRow,
  incoming: SyncOperationInput,
): boolean =>
  existing.entityType === incoming.entityType &&
  existing.entityId === incoming.entityId &&
  existing.operationType === incoming.operationType &&
  Number(existing.baseRevision ?? 0n) === incoming.baseRevision &&
  stableStringify(existing.payload ?? null) ===
    stableStringify(incoming.payload ?? null);

export const assertEquivalentSyncReplay = (
  existing: SyncOperationRow,
  incoming: SyncOperationInput,
): void => {
  if (isEquivalentSyncReplay(existing, incoming)) return;

  throw new AppError(
    409,
    'SYNC_IDEMPOTENCY_KEY_REUSE',
    'Idempotency key was already used for a different sync operation',
    {
      idempotencyKey: incoming.idempotencyKey,
      existingEntityType: existing.entityType,
      existingEntityId: existing.entityId,
      requestedEntityType: incoming.entityType,
      requestedEntityId: incoming.entityId,
    },
  );
};
