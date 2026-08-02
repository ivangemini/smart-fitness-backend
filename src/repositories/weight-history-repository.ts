import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  weightHistory,
  type WeightHistoryRow,
} from '../schema/fitness/weight-history.js';

export type UpsertWeightHistoryInput = {
  id: string;
  userId: string;
  measuredAt: Date;
  value: number;
  unit: string;
  source?: string | null;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteWeightHistoryInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class WeightHistoryRepository extends BaseRepository {
  async getById(id: string): Promise<WeightHistoryRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(weightHistory)
        .where(eq(weightHistory.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load weight history entry');
  }

  async upsert(input: UpsertWeightHistoryInput): Promise<WeightHistoryRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();

      if (!existing) {
        const [created] = await this.db
          .insert(weightHistory)
          .values({
            id: input.id,
            userId: input.userId,
            measuredAt: input.measuredAt,
            value: input.value,
            unit: input.unit,
            source: input.source ?? null,
            deviceId: input.deviceId ?? null,
            updatedBy: input.userId,
            revision: BigInt(input.revision),
            createdAt: input.createdAt ?? updatedAt,
            updatedAt,
            deletedAt: null,
          })
          .returning();

        if (!created) {
          throw new Error('Weight history insert returned no row');
        }
        return created;
      }

      const [updated] = await this.db
        .update(weightHistory)
        .set({
          measuredAt: input.measuredAt,
          value: input.value,
          unit: input.unit,
          source: input.source ?? null,
          deviceId: input.deviceId ?? null,
          updatedBy: input.userId,
          revision: BigInt(input.revision),
          updatedAt,
          deletedAt: null,
        })
        .where(
          and(
            eq(weightHistory.id, input.id),
            eq(weightHistory.userId, input.userId),
          ),
        )
        .returning();

      if (!updated) {
        throw new Error('Weight history update returned no row');
      }
      return updated;
    }, 'Failed to upsert weight history entry');
  }

  async softDelete(
    input: DeleteWeightHistoryInput,
  ): Promise<WeightHistoryRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(weightHistory)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(weightHistory.id, input.id),
            eq(weightHistory.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete weight history entry');
  }
}
