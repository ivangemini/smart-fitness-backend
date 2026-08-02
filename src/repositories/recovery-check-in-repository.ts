import { and, desc, eq, gte, isNull } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  recoveryCheckIns,
  type RecoveryCheckInRow,
} from '../schema/fitness/recovery-check-ins.js';

export type UpsertRecoveryCheckInInput = {
  id: string;
  userId: string;
  recordedAt: Date;
  sleepDurationHours?: number | null;
  sleepQuality?: number | null;
  fatigue?: number | null;
  soreness?: number | null;
  stress?: number | null;
  painInterference?: number | null;
  readiness?: number | null;
  notes?: string | null;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteRecoveryCheckInInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class RecoveryCheckInRepository extends BaseRepository {
  async getById(id: string): Promise<RecoveryCheckInRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(recoveryCheckIns)
        .where(eq(recoveryCheckIns.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load recovery check-in');
  }

  async listRecentForUser(
    userId: string,
    since: Date,
    limit = 14,
  ): Promise<RecoveryCheckInRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(recoveryCheckIns)
          .where(
            and(
              eq(recoveryCheckIns.userId, userId),
              gte(recoveryCheckIns.recordedAt, since),
              isNull(recoveryCheckIns.deletedAt),
            ),
          )
          .orderBy(desc(recoveryCheckIns.recordedAt))
          .limit(limit),
      'Failed to load recent recovery check-ins',
    );
  }

  async upsert(input: UpsertRecoveryCheckInInput): Promise<RecoveryCheckInRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        recordedAt: input.recordedAt,
        sleepDurationHours: input.sleepDurationHours ?? null,
        sleepQuality: input.sleepQuality ?? null,
        fatigue: input.fatigue ?? null,
        soreness: input.soreness ?? null,
        stress: input.stress ?? null,
        painInterference: input.painInterference ?? null,
        readiness: input.readiness ?? null,
        notes: input.notes ?? null,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(recoveryCheckIns)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created)
          throw new Error('Recovery check-in insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(recoveryCheckIns)
        .set(values)
        .where(
          and(
            eq(recoveryCheckIns.id, input.id),
            eq(recoveryCheckIns.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('Recovery check-in update returned no row');
      return updated;
    }, 'Failed to upsert recovery check-in');
  }

  async softDelete(
    input: DeleteRecoveryCheckInInput,
  ): Promise<RecoveryCheckInRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(recoveryCheckIns)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(recoveryCheckIns.id, input.id),
            eq(recoveryCheckIns.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete recovery check-in');
  }
}
