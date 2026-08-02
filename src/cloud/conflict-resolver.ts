import { randomUUID } from 'node:crypto';

import type { ConflictRecord } from '../lib/sync.js';

export type CreateConflictRecordInput = {
  userId: string;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  baseRevision: number;
  localRevision: number | null;
  remoteRevision: number | null;
  localPayload?: Record<string, unknown> | null;
  remotePayload?: Record<string, unknown> | null;
  reason?: string;
};

export class CloudConflictResolver {
  createConflictRecord(
    input: CreateConflictRecordInput,
    revision: number,
  ): ConflictRecord {
    return {
      id: randomUUID(),
      userId: input.userId,
      deviceId: input.deviceId,
      entityType: input.entityType,
      entityId: input.entityId,
      conflictType: 'revision_mismatch',
      status: 'pending',
      baseRevision: input.baseRevision,
      localRevision: input.localRevision,
      remoteRevision: input.remoteRevision,
      localPayload: input.localPayload ?? null,
      remotePayload: input.remotePayload ?? null,
      resolvedPayload: null,
      resolutionStrategy: 'server_wins',
      reason:
        input.reason ?? 'Client revision does not match the server revision',
      detectedAt: new Date().toISOString(),
      resolvedAt: null,
      revision,
    };
  }
}
