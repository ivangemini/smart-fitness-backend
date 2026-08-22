import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import {
  getAccountDeletionReceipt,
  markAccountDeletionReceiptPending,
} from '../../repositories/account-deletion-receipt-repository.js';
import { DataAccessExportCleanupOperationRepository } from '../../repositories/data-access-export-cleanup-operation-repository.js';
import { accountDeletionReceipts } from '../../schema/account-deletion-receipts.js';
import {
  dataAccessExportArtifacts,
  dataAccessExportCleanupOperations,
  dataAccessExportDownloadGrants,
} from '../../schema/data-access-export-delivery.js';
import { createAccountDeletionCleanup } from '../auth/account-deletion-cleanup-service.js';
import {
  recordAdminAuditEvent,
  type AdminPrincipal,
} from './access-control.js';

export type AdminPrivacyControlOptions = {
  objectStorageProvider?: PrivateObjectStorageProvider;
  labObjectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
};

export type AdminExportArtifact = {
  artifactReference: string;
  state: string;
  failureCode: string | null;
  expiresAt: string;
  updatedAt: string;
  cleanupStatus: string | null;
  cleanupDueAt: string | null;
  cleanupAttemptCount: number | null;
  cleanupLastErrorCode: string | null;
};

export type AdminBlockedDeletionReceipt = {
  requestId: string;
  blockerCode: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
};

export class AdminPrivacyControlService {
  constructor(
    private readonly db: Database,
    private readonly options: AdminPrivacyControlOptions = {},
  ) {}

  async listExportArtifacts(limit: number) {
    const rows = await this.db
      .select({
        artifactReference: dataAccessExportArtifacts.artifactReference,
        state: dataAccessExportArtifacts.state,
        failureCode: dataAccessExportArtifacts.failureCode,
        expiresAt: dataAccessExportArtifacts.expiresAt,
        updatedAt: dataAccessExportArtifacts.updatedAt,
        cleanupStatus: dataAccessExportCleanupOperations.status,
        cleanupDueAt: dataAccessExportCleanupOperations.dueAt,
        cleanupAttemptCount: dataAccessExportCleanupOperations.attemptCount,
        cleanupLastErrorCode: dataAccessExportCleanupOperations.lastErrorCode,
      })
      .from(dataAccessExportArtifacts)
      .leftJoin(
        dataAccessExportCleanupOperations,
        eq(
          dataAccessExportCleanupOperations.artifactId,
          dataAccessExportArtifacts.id,
        ),
      )
      .where(
        inArray(dataAccessExportArtifacts.state, [
          'pending_storage',
          'available',
          'revoked',
          'failed',
        ]),
      )
      .orderBy(
        desc(dataAccessExportArtifacts.updatedAt),
        desc(dataAccessExportArtifacts.id),
      )
      .limit(limit);

    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      artifacts: rows.map((row): AdminExportArtifact => ({
        artifactReference: row.artifactReference,
        state: row.state,
        failureCode: row.failureCode,
        expiresAt: row.expiresAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        cleanupStatus: row.cleanupStatus,
        cleanupDueAt: row.cleanupDueAt?.toISOString() ?? null,
        cleanupAttemptCount: row.cleanupAttemptCount,
        cleanupLastErrorCode: row.cleanupLastErrorCode,
      })),
    };
  }

  async listBlockedDeletionReceipts(limit: number) {
    const rows = await this.db
      .select({
        requestId: accountDeletionReceipts.requestId,
        blockerCode: accountDeletionReceipts.blockerCode,
        createdAt: accountDeletionReceipts.createdAt,
        updatedAt: accountDeletionReceipts.updatedAt,
        expiresAt: accountDeletionReceipts.expiresAt,
      })
      .from(accountDeletionReceipts)
      .where(eq(accountDeletionReceipts.status, 'blocked'))
      .orderBy(
        desc(accountDeletionReceipts.updatedAt),
        desc(accountDeletionReceipts.requestId),
      )
      .limit(limit);

    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      receipts: rows.flatMap((row): AdminBlockedDeletionReceipt[] =>
        row.blockerCode
          ? [
              {
                requestId: row.requestId,
                blockerCode: row.blockerCode,
                createdAt: row.createdAt.toISOString(),
                updatedAt: row.updatedAt.toISOString(),
                expiresAt: row.expiresAt.toISOString(),
              },
            ]
          : [],
      ),
    };
  }

  async revokeExportArtifact(input: {
    actor: AdminPrincipal;
    requestId: string;
    artifactReference: string;
  }) {
    return this.db.transaction(async (tx) => {
      const [artifact] = await tx
        .select()
        .from(dataAccessExportArtifacts)
        .where(
          eq(
            dataAccessExportArtifacts.artifactReference,
            input.artifactReference,
          ),
        )
        .limit(1)
        .for('update');
      if (!artifact) {
        throw new AppError(
          404,
          'ADMIN_PRIVACY_ARTIFACT_NOT_FOUND',
          'Data export artifact was not found',
        );
      }
      if (artifact.state === 'deleted') {
        throw new AppError(
          409,
          'ADMIN_PRIVACY_ARTIFACT_DELETED',
          'Deleted data export artifacts are immutable',
        );
      }

      const now = new Date();
      if (artifact.state !== 'revoked') {
        const [updated] = await tx
          .update(dataAccessExportArtifacts)
          .set({
            state: 'revoked',
            failureCode: null,
            revokedAt: now,
            failedAt: null,
            stateVersion: sql`${dataAccessExportArtifacts.stateVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(dataAccessExportArtifacts.id, artifact.id),
              inArray(dataAccessExportArtifacts.state, [
                'pending_storage',
                'available',
                'failed',
              ]),
            ),
          )
          .returning({ id: dataAccessExportArtifacts.id });
        if (!updated) {
          throw new AppError(
            409,
            'ADMIN_PRIVACY_ARTIFACT_STALE',
            'Data export artifact changed before revocation completed',
          );
        }
      }

      const grants = await tx
        .update(dataAccessExportDownloadGrants)
        .set({ revokedAt: now })
        .where(
          and(
            eq(dataAccessExportDownloadGrants.artifactId, artifact.id),
            isNull(dataAccessExportDownloadGrants.revokedAt),
          ),
        )
        .returning({ id: dataAccessExportDownloadGrants.id });

      const cleanupRepository = new DataAccessExportCleanupOperationRepository(
        tx,
      );
      const scheduled = await cleanupRepository.makeOwnerCleanupDue(
        artifact.userId,
        now,
      );

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'privacy.export.revoke',
        targetType: 'data_access_export_artifact',
        targetId: artifact.artifactReference,
        requestId: input.requestId,
        metadata: {
          previousState: artifact.state,
          grantsRevoked: grants.length,
          cleanupOperationsScheduled: scheduled,
        },
      });

      return {
        ok: true as const,
        artifactReference: artifact.artifactReference,
        grantsRevoked: grants.length,
        cleanupOperationsScheduled: scheduled,
      };
    });
  }

  async scheduleExportCleanup(input: {
    actor: AdminPrincipal;
    requestId: string;
    artifactReference: string;
  }) {
    return this.db.transaction(async (tx) => {
      const [artifact] = await tx
        .select()
        .from(dataAccessExportArtifacts)
        .where(
          eq(
            dataAccessExportArtifacts.artifactReference,
            input.artifactReference,
          ),
        )
        .limit(1)
        .for('update');
      if (!artifact) {
        throw new AppError(
          404,
          'ADMIN_PRIVACY_ARTIFACT_NOT_FOUND',
          'Data export artifact was not found',
        );
      }
      if (artifact.state === 'deleted') {
        throw new AppError(
          409,
          'ADMIN_PRIVACY_ARTIFACT_DELETED',
          'Deleted data export artifacts are immutable',
        );
      }

      const scheduled = await new DataAccessExportCleanupOperationRepository(
        tx,
      ).makeOwnerCleanupDue(artifact.userId, new Date());
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'privacy.cleanup.schedule',
        targetType: 'data_access_export_artifact',
        targetId: artifact.artifactReference,
        requestId: input.requestId,
        metadata: { cleanupOperationsScheduled: scheduled },
      });
      return {
        ok: true as const,
        artifactReference: artifact.artifactReference,
        cleanupOperationsScheduled: scheduled,
      };
    });
  }

  async retryDeletionCleanup(input: {
    actor: AdminPrincipal;
    requestId: string;
    deletionRequestId: string;
  }) {
    const receipt = await getAccountDeletionReceipt(
      this.db,
      input.deletionRequestId,
    );
    if (!receipt || receipt.status !== 'blocked' || !receipt.ownerUserId) {
      throw new AppError(
        404,
        'ADMIN_PRIVACY_DELETION_NOT_BLOCKED',
        'Blocked account deletion receipt was not found',
      );
    }
    if (receipt.blockerCode === 'legal_hold_active') {
      throw new AppError(
        409,
        'ADMIN_PRIVACY_LEGAL_HOLD_ACTIVE',
        'Legal hold cannot be bypassed from the admin console',
      );
    }

    await recordAdminAuditEvent(this.db, {
      actor: input.actor,
      action: 'privacy.deletion.cleanup_retry_requested',
      targetType: 'account_deletion_receipt',
      targetId: receipt.requestId,
      requestId: input.requestId,
      metadata: { blockerCode: receipt.blockerCode },
    });

    const prepareCleanup = createAccountDeletionCleanup(this.db, this.options);
    await prepareCleanup(receipt.ownerUserId);

    return this.db.transaction(async (tx) => {
      const current = await getAccountDeletionReceipt(tx, receipt.requestId);
      const currentOwnerUserId = current?.ownerUserId;
      if (
        !current ||
        current.status !== 'blocked' ||
        !currentOwnerUserId ||
        currentOwnerUserId !== receipt.ownerUserId
      ) {
        throw new AppError(
          409,
          'ADMIN_PRIVACY_DELETION_STALE',
          'Account deletion receipt changed during cleanup recovery',
        );
      }

      const pending = await markAccountDeletionReceiptPending(
        tx,
        current.requestId,
        currentOwnerUserId,
        new Date(),
      );
      if (!pending) {
        throw new AppError(
          409,
          'ADMIN_PRIVACY_DELETION_STALE',
          'Account deletion receipt could not be returned to pending state',
        );
      }

      const cleanupOperationsScheduled =
        await new DataAccessExportCleanupOperationRepository(
          tx,
        ).makeOwnerCleanupDue(currentOwnerUserId, new Date());
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'privacy.deletion.cleanup_retry_succeeded',
        targetType: 'account_deletion_receipt',
        targetId: current.requestId,
        requestId: input.requestId,
        metadata: {
          previousBlockerCode: current.blockerCode,
          cleanupOperationsScheduled,
        },
      });

      return {
        ok: true as const,
        requestId: current.requestId,
        status: pending.status,
        cleanupOperationsScheduled,
      };
    });
  }
}
