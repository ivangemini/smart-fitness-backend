import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  fitnessProfiles,
  type FitnessProfileRow,
} from '../schema/fitness/fitness-profiles.js';

export type UpsertFitnessProfileInput = {
  id: string;
  userId: string;
  dateOfBirth?: Date | null;
  calculationSex?: string | null;
  heightCm?: number | null;
  goal?: string | null;
  activityLevel?: string | null;
  trainingExperience?: string | null;
  trainingDaysPerWeek?: number | null;
  targetWeightKg?: number | null;
  targetWeeklyWeightChangeKg?: number | null;
  activeTrainingProgramId?: string | null;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteFitnessProfileInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class FitnessProfileRepository extends BaseRepository {
  async getById(id: string): Promise<FitnessProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(fitnessProfiles)
        .where(eq(fitnessProfiles.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load fitness profile');
  }

  async getByUserId(userId: string): Promise<FitnessProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(fitnessProfiles)
        .where(eq(fitnessProfiles.userId, userId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load fitness profile for user');
  }

  async upsert(input: UpsertFitnessProfileInput): Promise<FitnessProfileRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();
      const values = {
        userId: input.userId,
        dateOfBirth: input.dateOfBirth ?? null,
        calculationSex: input.calculationSex ?? null,
        heightCm: input.heightCm ?? null,
        goal: input.goal ?? null,
        activityLevel: input.activityLevel ?? null,
        trainingExperience: input.trainingExperience ?? null,
        trainingDaysPerWeek: input.trainingDaysPerWeek ?? null,
        targetWeightKg: input.targetWeightKg ?? null,
        targetWeeklyWeightChangeKg: input.targetWeeklyWeightChangeKg ?? null,
        activeTrainingProgramId: input.activeTrainingProgramId ?? null,
        deviceId: input.deviceId ?? null,
        updatedBy: input.userId,
        revision: BigInt(input.revision),
        updatedAt,
        deletedAt: null,
      };

      if (!existing) {
        const [created] = await this.db
          .insert(fitnessProfiles)
          .values({
            id: input.id,
            ...values,
            createdAt: input.createdAt ?? updatedAt,
          })
          .returning();
        if (!created) {
          throw new Error('Fitness profile insert returned no row');
        }
        return created;
      }

      const [updated] = await this.db
        .update(fitnessProfiles)
        .set(values)
        .where(
          and(
            eq(fitnessProfiles.id, input.id),
            eq(fitnessProfiles.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error('Fitness profile update returned no row');
      }
      return updated;
    }, 'Failed to upsert fitness profile');
  }

  async softDelete(
    input: DeleteFitnessProfileInput,
  ): Promise<FitnessProfileRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(fitnessProfiles)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(fitnessProfiles.id, input.id),
            eq(fitnessProfiles.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete fitness profile');
  }
}
