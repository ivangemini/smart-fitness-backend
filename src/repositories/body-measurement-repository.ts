import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  bodyMeasurements,
  type BodyMeasurementRow,
} from '../schema/fitness/body-measurements.js';

export type UpsertBodyMeasurementInput = {
  id: string;
  userId: string;
  measuredAt: Date;
  measurementType: string;
  bodyPart?: string | null;
  value: number;
  unit: string;
  deviceId?: string | null;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export type DeleteBodyMeasurementInput = {
  id: string;
  userId: string;
  deviceId?: string | null;
  revision: number;
  deletedAt: Date;
};

export class BodyMeasurementRepository extends BaseRepository {
  async getById(id: string): Promise<BodyMeasurementRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(bodyMeasurements)
        .where(eq(bodyMeasurements.id, id))
        .limit(1);
      return row ?? null;
    }, 'Failed to load body measurement');
  }

  async upsert(input: UpsertBodyMeasurementInput): Promise<BodyMeasurementRow> {
    return this.execute(async () => {
      const existing = await this.getById(input.id);
      const updatedAt = input.updatedAt ?? new Date();

      if (!existing) {
        const [created] = await this.db
          .insert(bodyMeasurements)
          .values({
            id: input.id,
            userId: input.userId,
            measuredAt: input.measuredAt,
            measurementType: input.measurementType,
            bodyPart: input.bodyPart ?? null,
            value: input.value,
            unit: input.unit,
            deviceId: input.deviceId ?? null,
            updatedBy: input.userId,
            revision: BigInt(input.revision),
            createdAt: input.createdAt ?? updatedAt,
            updatedAt,
            deletedAt: null,
          })
          .returning();

        if (!created)
          throw new Error('Body measurement insert returned no row');
        return created;
      }

      const [updated] = await this.db
        .update(bodyMeasurements)
        .set({
          measuredAt: input.measuredAt,
          measurementType: input.measurementType,
          bodyPart: input.bodyPart ?? null,
          value: input.value,
          unit: input.unit,
          deviceId: input.deviceId ?? null,
          updatedBy: input.userId,
          revision: BigInt(input.revision),
          updatedAt,
          deletedAt: null,
        })
        .where(
          and(
            eq(bodyMeasurements.id, input.id),
            eq(bodyMeasurements.userId, input.userId),
          ),
        )
        .returning();

      if (!updated) throw new Error('Body measurement update returned no row');
      return updated;
    }, 'Failed to upsert body measurement');
  }

  async softDelete(
    input: DeleteBodyMeasurementInput,
  ): Promise<BodyMeasurementRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(bodyMeasurements)
        .set({
          deletedAt: input.deletedAt,
          updatedAt: input.deletedAt,
          updatedBy: input.userId,
          deviceId: input.deviceId ?? null,
          revision: BigInt(input.revision),
        })
        .where(
          and(
            eq(bodyMeasurements.id, input.id),
            eq(bodyMeasurements.userId, input.userId),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to delete body measurement');
  }
}
