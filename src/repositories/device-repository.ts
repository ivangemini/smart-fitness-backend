import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ConflictRepositoryError,
  NotFoundRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import type { PaginationInput, PaginationResult } from '../db/repository.js';
import { devices, type DeviceRow } from '../schema/devices.js';

export type RegisterDeviceInput = {
  userId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
};

export type UpdateLastSeenInput = {
  appVersion?: string;
  expectedRevision?: number | bigint;
};

export type RevokeDeviceInput = {
  expectedRevision?: number | bigint;
};

export class DeviceRepository extends BaseRepository {
  async registerDevice(input: RegisterDeviceInput): Promise<DeviceRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(devices)
        .values({
          userId: assertNonEmptyString(input.userId, 'userId'),
          deviceName: assertNonEmptyString(input.deviceName, 'deviceName'),
          platform: assertNonEmptyString(input.platform, 'platform'),
          appVersion: assertNonEmptyString(input.appVersion, 'appVersion'),
          lastSeenAt: new Date(),
          deletedAt: null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [devices.userId, devices.deviceName, devices.platform],
          set: {
            appVersion: assertNonEmptyString(input.appVersion, 'appVersion'),
            lastSeenAt: new Date(),
            deletedAt: null,
            updatedAt: new Date(),
            revision: sql`${devices.revision} + 1`,
          },
        })
        .returning();

      return this.requireRow(
        row,
        new ValidationRepositoryError('Failed to register device', {
          userId: input.userId,
        }),
      );
    }, 'Failed to register device');
  }

  async updateLastSeen(
    deviceId: string,
    input: UpdateLastSeenInput = {},
  ): Promise<DeviceRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(input.expectedRevision);
      const current = await this.getById(deviceId, { includeDeleted: true });
      if (!current || current.deletedAt) {
        throw new NotFoundRepositoryError('Device not found', { deviceId });
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('Device revision conflict', {
          deviceId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const patch: Record<string, unknown> = {
        lastSeenAt: new Date(),
        updatedAt: new Date(),
        revision: sql`${devices.revision} + 1`,
      };

      if (input.appVersion !== undefined) {
        patch.appVersion = assertNonEmptyString(input.appVersion, 'appVersion');
      }

      const conditions = [eq(devices.id, deviceId), isNull(devices.deletedAt)];
      if (expectedRevision !== undefined) {
        conditions.push(eq(devices.revision, expectedRevision));
      }

      const [row] = await this.db
        .update(devices)
        .set(patch)
        .where(and(...conditions))
        .returning();
      return this.requireRow(
        row,
        expectedRevision !== undefined
          ? new ConflictRepositoryError('Device revision conflict', {
              deviceId,
              expectedRevision: expectedRevision.toString(),
            })
          : new NotFoundRepositoryError('Device not found', { deviceId }),
      );
    }, 'Failed to update device last seen');
  }

  async revoke(
    deviceId: string,
    input: RevokeDeviceInput = {},
  ): Promise<DeviceRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(input.expectedRevision);
      const current = await this.getById(deviceId, { includeDeleted: true });
      if (!current) {
        throw new NotFoundRepositoryError('Device not found', { deviceId });
      }

      if (current.deletedAt) {
        return current;
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('Device revision conflict', {
          deviceId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const conditions = [eq(devices.id, deviceId), isNull(devices.deletedAt)];
      if (expectedRevision !== undefined) {
        conditions.push(eq(devices.revision, expectedRevision));
      }

      const [row] = await this.db
        .update(devices)
        .set({
          deletedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${devices.revision} + 1`,
        })
        .where(and(...conditions))
        .returning();

      return this.requireRow(
        row,
        expectedRevision !== undefined
          ? new ConflictRepositoryError('Device revision conflict', {
              deviceId,
              expectedRevision: expectedRevision.toString(),
            })
          : new NotFoundRepositoryError('Device not found', { deviceId }),
      );
    }, 'Failed to revoke device');
  }

  async getById(
    deviceId: string,
    options: { includeDeleted?: boolean } = {},
  ): Promise<DeviceRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(devices)
        .where(eq(devices.id, deviceId))
        .limit(1);
      if (!row) {
        return null;
      }

      if (!options.includeDeleted && row.deletedAt) {
        return null;
      }

      return row;
    }, 'Failed to load device by id');
  }

  async listUserDevices(
    userId: string,
    options: PaginationInput = {},
  ): Promise<PaginationResult<DeviceRow>> {
    return this.execute(async () => {
      const { limit, offset } = this.normalizePagination(options);
      const filter = and(eq(devices.userId, userId), isNull(devices.deletedAt));

      const items = await this.db
        .select()
        .from(devices)
        .where(filter)
        .orderBy(desc(devices.lastSeenAt), desc(devices.createdAt))
        .limit(limit)
        .offset(offset);

      const countRows = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(devices)
        .where(filter);
      const count = countRows[0]?.count ?? 0;

      return this.paginate(items, count, { limit, offset }, limit);
    }, 'Failed to list user devices');
  }
}
