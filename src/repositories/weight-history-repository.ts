import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { ConflictRepositoryError, NotFoundRepositoryError, ValidationRepositoryError, assertNonEmptyString } from '../lib/repository-errors.js';
import { weightHistory, type WeightHistoryRow } from '../schema/fitness/weight-history.js';

export type WeightHistoryRecord = {
  id: string;
  userId: string;
  weight: number;
  recordedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  revision: number;
  deviceId: string | null;
};

export type CreateWeightHistoryInput = {
  id: string;
  userId: string;
  deviceId: string;
  weight: number;
  recordedAt: string;
  revision: number;
  createdAt?: string;
  updatedAt?: string;
};

export type UpdateWeightHistoryInput = {
  id: string;
  userId: string;
  deviceId: string;
  weight: number;
  recordedAt: string;
  expectedRevision: number;
  revision: number;
  updatedAt?: string;
};

export type DeleteWeightHistoryInput = {
  id: string;
  userId: string;
  deviceId: string;
  expectedRevision: number;
  revision: number;
  deletedAt?: string;
  updatedAt?: string;
};

const toIsoString = (value: Date | null | undefined): string | null => (value ? value.toISOString() : null);

const toRecord = (row: WeightHistoryRow): WeightHistoryRecord => ({
  id: row.id,
  userId: row.userId,
  weight: row.value,
  recordedAt: row.measuredAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  deletedAt: toIsoString(row.deletedAt),
  revision: Number(row.revision),
  deviceId: row.deviceId,
});

const assertWeight = (weight: number): number => {
  if (!Number.isFinite(weight)) {
    throw new ValidationRepositoryError('weight must be a finite number', { weight });
  }

  return weight;
};

const assertRecordedAt = (recordedAt: string): string => {
  const timestamp = Date.parse(recordedAt);
  if (!Number.isFinite(timestamp)) {
    throw new ValidationRepositoryError('recordedAt must be a valid timestamp', { recordedAt });
  }

  return new Date(timestamp).toISOString();
};

export class WeightHistoryRepository extends BaseRepository {
  async getById(userId: string, id: string, options: { includeDeleted?: boolean } = {}): Promise<WeightHistoryRecord | null> {
    return this.execute(async () => {
      const [row] = await this.db.select().from(weightHistory).where(and(eq(weightHistory.userId, userId), eq(weightHistory.id, id))).limit(1);
      if (!row) {
        return null;
      }

      if (!options.includeDeleted && row.deletedAt) {
        return null;
      }

      return toRecord(row);
    }, 'Failed to load weight history entry');
  }

  async listSinceRevision(userId: string, revision: number): Promise<WeightHistoryRecord[]> {
    return this.execute(async () => {
      const rows = await this.db
        .select()
        .from(weightHistory)
        .where(and(eq(weightHistory.userId, userId), gt(weightHistory.revision, BigInt(revision))))
        .orderBy(asc(weightHistory.revision), asc(weightHistory.createdAt));

      return rows.map(toRecord);
    }, 'Failed to list weight history changes');
  }

  async getLatestRevision(userId: string): Promise<number> {
    return this.execute(async () => {
      const [row] = await this.db.select({ revision: sql<bigint | null>`max(${weightHistory.revision})` }).from(weightHistory).where(eq(weightHistory.userId, userId));
      return Number(row?.revision ?? 0n);
    }, 'Failed to load weight history revision');
  }

  async create(input: CreateWeightHistoryInput): Promise<WeightHistoryRecord> {
    return this.execute(async () => {
      const createdAt = input.createdAt ? new Date(assertRecordedAt(input.createdAt)) : new Date();
      const updatedAt = input.updatedAt ? new Date(assertRecordedAt(input.updatedAt)) : createdAt;
      const [row] = await this.db
        .insert(weightHistory)
        .values({
          id: assertNonEmptyString(input.id, 'id'),
          userId: assertNonEmptyString(input.userId, 'userId'),
          deviceId: assertNonEmptyString(input.deviceId, 'deviceId'),
          measuredAt: new Date(assertRecordedAt(input.recordedAt)),
          value: assertWeight(input.weight),
          unit: 'kg',
          source: 'sync',
          notes: null,
          createdAt,
          updatedAt,
          deletedAt: null,
          revision: BigInt(input.revision),
        })
        .onConflictDoNothing()
        .returning();

      if (!row) {
        throw new ConflictRepositoryError('Weight history entry already exists', { id: input.id, userId: input.userId });
      }

      return toRecord(row);
    }, 'Failed to create weight history entry');
  }

  async update(input: UpdateWeightHistoryInput): Promise<WeightHistoryRecord> {
    return this.execute(async () => {
      const current = await this.getById(input.userId, input.id, { includeDeleted: true });
      if (!current) {
        throw new NotFoundRepositoryError('Weight history entry not found', { id: input.id, userId: input.userId });
      }

      if (current.revision !== input.expectedRevision) {
        throw new ConflictRepositoryError('Weight history revision conflict', {
          id: input.id,
          expectedRevision: input.expectedRevision,
          actualRevision: current.revision,
        });
      }

      const updatedAt = input.updatedAt ? new Date(assertRecordedAt(input.updatedAt)) : new Date();
      const [row] = await this.db
        .update(weightHistory)
        .set({
          deviceId: assertNonEmptyString(input.deviceId, 'deviceId'),
          measuredAt: new Date(assertRecordedAt(input.recordedAt)),
          value: assertWeight(input.weight),
          unit: 'kg',
          source: 'sync',
          updatedAt,
          deletedAt: null,
          revision: BigInt(input.revision),
        })
        .where(and(eq(weightHistory.userId, input.userId), eq(weightHistory.id, input.id), isNull(weightHistory.deletedAt)))
        .returning();

      if (!row) {
        throw new ConflictRepositoryError('Weight history revision conflict', {
          id: input.id,
          expectedRevision: input.expectedRevision,
        });
      }

      return toRecord(row);
    }, 'Failed to update weight history entry');
  }

  async delete(input: DeleteWeightHistoryInput): Promise<WeightHistoryRecord> {
    return this.execute(async () => {
      const current = await this.getById(input.userId, input.id, { includeDeleted: true });
      if (!current) {
        throw new NotFoundRepositoryError('Weight history entry not found', { id: input.id, userId: input.userId });
      }

      if (current.revision !== input.expectedRevision) {
        throw new ConflictRepositoryError('Weight history revision conflict', {
          id: input.id,
          expectedRevision: input.expectedRevision,
          actualRevision: current.revision,
        });
      }

      const updatedAt = input.updatedAt ? new Date(assertRecordedAt(input.updatedAt)) : new Date();
      const deletedAt = input.deletedAt ? new Date(assertRecordedAt(input.deletedAt)) : updatedAt;
      const [row] = await this.db
        .update(weightHistory)
        .set({
          deviceId: assertNonEmptyString(input.deviceId, 'deviceId'),
          updatedAt,
          deletedAt,
          revision: BigInt(input.revision),
        })
        .where(and(eq(weightHistory.userId, input.userId), eq(weightHistory.id, input.id)))
        .returning();

      if (!row) {
        throw new ConflictRepositoryError('Weight history revision conflict', {
          id: input.id,
          expectedRevision: input.expectedRevision,
        });
      }

      return toRecord(row);
    }, 'Failed to delete weight history entry');
  }
}
