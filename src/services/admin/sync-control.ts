import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { conflicts } from '../../schema/sync/conflicts.js';
import {
  createSyncConflictResolutionService,
  type SyncConflictResolutionChoice,
} from '../sync/index.js';
import {
  recordAdminAuditEvent,
  type AdminPrincipal,
} from './access-control.js';

export type AdminResolvableSyncConflict = {
  id: string;
  entityType: string;
  conflictType: string;
  expectedConflictRevision: number;
  expectedRemoteRevision: number;
  localState: 'present' | 'deleted';
  remoteState: 'present' | 'deleted';
  detectedAt: string;
  updatedAt: string;
};

export class AdminSyncControlService {
  constructor(private readonly db: Database) {}

  async listResolvableConflicts(limit: number) {
    const rows = await this.db
      .select()
      .from(conflicts)
      .where(
        and(
          eq(conflicts.status, 'pending'),
          eq(conflicts.conflictType, 'revision_mismatch'),
          isNotNull(conflicts.deviceId),
          isNotNull(conflicts.remoteRevision),
          sql`(
            (${conflicts.localPayload} is null and ${conflicts.remotePayload} is not null)
            or (${conflicts.localPayload} is not null and ${conflicts.remotePayload} is null)
          )`,
        ),
      )
      .orderBy(desc(conflicts.updatedAt), desc(conflicts.id))
      .limit(limit);

    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      conflicts: rows.map((row): AdminResolvableSyncConflict => ({
        id: row.id,
        entityType: row.entityType,
        conflictType: row.conflictType,
        expectedConflictRevision: Number(row.revision),
        expectedRemoteRevision: Number(row.remoteRevision),
        localState: row.localPayload === null ? 'deleted' : 'present',
        remoteState: row.remotePayload === null ? 'deleted' : 'present',
        detectedAt: row.detectedAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }

  async resolveConflict(input: {
    actor: AdminPrincipal;
    requestId: string;
    conflictId: string;
    expectedConflictRevision: number;
    expectedRemoteRevision: number;
    choice: SyncConflictResolutionChoice;
  }) {
    const [conflict] = await this.db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, input.conflictId))
      .limit(1);
    if (!conflict) {
      throw new AppError(
        404,
        'SYNC_CONFLICT_NOT_FOUND',
        'Sync conflict was not found',
      );
    }
    const deviceId = conflict.deviceId ?? conflict.resolvedByDeviceId;
    if (!deviceId) {
      throw new AppError(
        409,
        'ADMIN_SYNC_CONFLICT_DEVICE_MISSING',
        'Sync conflict has no device context for a safe resolution',
      );
    }

    const idempotencyKey = [
      'admin-sync',
      conflict.id,
      String(input.expectedConflictRevision),
      input.choice,
    ].join(':');
    const service = createSyncConflictResolutionService(this.db, {
      onResolved: async (event) => {
        await event.db
          .update(conflicts)
          .set({
            reason:
              event.choice === 'keep_local'
                ? 'Administrator selected the local version'
                : 'Administrator selected the remote version',
          })
          .where(eq(conflicts.id, event.conflictId));
        await recordAdminAuditEvent(event.db, {
          actor: input.actor,
          action: 'sync.conflict.resolve',
          targetType: 'sync_conflict',
          targetId: event.conflictId,
          requestId: input.requestId,
          metadata: {
            choice: event.choice,
            entityType: event.entityType,
            revision: event.revision,
            duplicate: event.duplicate,
          },
        });
      },
    });

    const result = await service.resolve(conflict.userId, {
      deviceId,
      conflictId: conflict.id,
      expectedConflictRevision: input.expectedConflictRevision,
      expectedRemoteRevision: input.expectedRemoteRevision,
      choice: input.choice,
      idempotencyKey,
    });

    return {
      schemaVersion: 1 as const,
      conflictId: result.conflictId,
      entityType: result.entityType,
      status: result.status,
      choice: result.choice,
      revision: result.revision,
      resolvedAt: result.resolvedAt,
      duplicate: result.duplicate,
    };
  }
}
