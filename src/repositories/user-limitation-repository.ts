import { and, desc, eq, isNull } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  userLimitations,
  type UserLimitationKind,
  type UserLimitationRow,
  type UserLimitationSeverity,
  type UserLimitationSide,
  type UserLimitationStatus,
  type UserLimitationTrainingImpact,
} from '../schema/fitness/user-limitations.js';

export type UpsertUserLimitationInput = {
  id: string;
  userId: string;
  kind: UserLimitationKind;
  bodyRegion: string;
  side: UserLimitationSide;
  severity: UserLimitationSeverity;
  status: UserLimitationStatus;
  trainingImpact: UserLimitationTrainingImpact;
  movementPatterns: string[];
  onsetDate?: Date | null;
  resolvedDate?: Date | null;
  notes?: string | null;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteUserLimitationInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class UserLimitationRepository extends BaseRepository {
  async getById(id: string): Promise<UserLimitationRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(userLimitations)
        .where(eq(userLimitations.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load user limitation');
  }

  async listActiveForUser(userId: string): Promise<UserLimitationRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(userLimitations)
          .where(
            and(
              eq(userLimitations.userId, userId),
              eq(userLimitations.status, 'active'),
              isNull(userLimitations.deletedAt),
            ),
          )
          .orderBy(desc(userLimitations.updatedAt)),
      'Failed to load active user limitations',
    );
  }

  async upsert(input: UpsertUserLimitationInput): Promise<UserLimitationRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        kind: input.kind,
        bodyRegion: input.bodyRegion,
        side: input.side,
        severity: input.severity,
        status: input.status,
        trainingImpact: input.trainingImpact,
        movementPatterns: input.movementPatterns,
        onsetDate: input.onsetDate ?? null,
        resolvedDate: input.resolvedDate ?? null,
        notes: input.notes ?? null,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(userLimitations)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) throw new Error('User limitation insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(userLimitations)
        .set(values)
        .where(
          and(
            eq(userLimitations.id, input.id),
            eq(userLimitations.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) throw new Error('User limitation update returned no row');
      return updated;
    }, 'Failed to upsert user limitation');
  }

  async softDelete(
    input: DeleteUserLimitationInput,
  ): Promise<UserLimitationRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(userLimitations)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(userLimitations.id, input.id),
            eq(userLimitations.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete user limitation');
  }
}
