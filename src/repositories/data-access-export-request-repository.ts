import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { InternalRepositoryError } from '../lib/repository-errors.js';
import {
  resolveDataAccessExportReplay,
  type DataAccessExportAuditMetadata,
  type DataAccessExportRequestIdentity,
} from '../privacy/data-access-export-audit.js';
import {
  dataAccessExportRequests,
  type DataAccessExportRequestRow,
} from '../schema/data-access-export-requests.js';

export type DataAccessExportRequestPersistResult =
  | { status: 'created'; row: DataAccessExportRequestRow }
  | { status: 'replay'; row: DataAccessExportRequestRow }
  | { status: 'conflict'; code: 'idempotency_key_reused' };

const toRequestIdentity = (
  metadata: DataAccessExportAuditMetadata,
): DataAccessExportRequestIdentity => ({
  auditSchemaVersion: metadata.auditSchemaVersion,
  preparationSchemaVersion: metadata.preparationSchemaVersion,
  format: metadata.format,
  canonicalSurfaceIds: metadata.canonicalSurfaceIds,
  requestFingerprint: metadata.requestFingerprint,
  idempotencyKeyHash: metadata.idempotencyKeyHash,
});

export class DataAccessExportRequestRepository extends BaseRepository {
  async getOwnedByRequestReference(
    userId: string,
    requestReference: string,
  ): Promise<DataAccessExportRequestRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(dataAccessExportRequests)
        .where(
          and(
            eq(dataAccessExportRequests.userId, userId),
            eq(dataAccessExportRequests.requestReference, requestReference),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned data-access export request');
  }

  async getOwnedByIdempotencyKeyHash(
    userId: string,
    idempotencyKeyHash: string,
  ): Promise<DataAccessExportRequestRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(dataAccessExportRequests)
        .where(
          and(
            eq(dataAccessExportRequests.userId, userId),
            eq(
              dataAccessExportRequests.idempotencyKeyHash,
              idempotencyKeyHash,
            ),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned idempotent data-access export request');
  }

  async createOrReplay(
    metadata: DataAccessExportAuditMetadata,
  ): Promise<DataAccessExportRequestPersistResult> {
    return this.execute(async () => {
      const keyedHash = metadata.idempotencyKeyHash;
      if (keyedHash) {
        const existing = await this.getOwnedByIdempotencyKeyHash(
          metadata.userId,
          keyedHash,
        );
        if (existing) {
          return this.resolveExisting(metadata, existing);
        }
      }

      const [created] = await this.db
        .insert(dataAccessExportRequests)
        .values({
          userId: metadata.userId,
          requestReference: metadata.requestReference,
          auditSchemaVersion: metadata.auditSchemaVersion,
          preparationSchemaVersion: metadata.preparationSchemaVersion,
          format: metadata.format,
          surfaceIds: [...metadata.canonicalSurfaceIds],
          requestFingerprint: metadata.requestFingerprint,
          idempotencyKeyHash: keyedHash,
          identityReverifiedAt: new Date(metadata.identityReverifiedAt),
          createdAt: new Date(metadata.createdAt),
        })
        .onConflictDoNothing(
          keyedHash
            ? {
                target: [
                  dataAccessExportRequests.userId,
                  dataAccessExportRequests.idempotencyKeyHash,
                ],
              }
            : { target: dataAccessExportRequests.requestReference },
        )
        .returning();

      if (created) return { status: 'created', row: created };

      if (keyedHash) {
        const replayed = await this.getOwnedByIdempotencyKeyHash(
          metadata.userId,
          keyedHash,
        );
        if (replayed) return this.resolveExisting(metadata, replayed);
      }

      throw new InternalRepositoryError(
        'Data-access export request insert returned no owned row',
      );
    }, 'Failed to persist data-access export request');
  }

  private resolveExisting(
    metadata: DataAccessExportAuditMetadata,
    existing: DataAccessExportRequestRow,
  ): DataAccessExportRequestPersistResult {
    if (!existing.idempotencyKeyHash) {
      throw new InternalRepositoryError(
        'Existing data-access export request is missing keyed identity',
      );
    }

    const decision = resolveDataAccessExportReplay({
      current: toRequestIdentity(metadata),
      userId: metadata.userId,
      existing: {
        userId: existing.userId,
        requestReference: existing.requestReference,
        requestFingerprint: existing.requestFingerprint,
        idempotencyKeyHash: existing.idempotencyKeyHash,
      },
    });

    if (decision.status === 'replay') {
      return { status: 'replay', row: existing };
    }
    if (decision.status === 'conflict') return decision;

    throw new InternalRepositoryError(
      'Data-access export keyed audit identity failed closed',
      { decision },
    );
  }
}
