import { and, eq, isNull } from 'drizzle-orm';

import type { RepositoryDb } from '../../db/repository.js';
import { pushDeviceRegistrations } from '../../schema/push-device-registrations.js';
import {
  validatePushDeviceRegistration,
  type PushDeviceRegistration,
} from './contracts.js';

export type PushDeviceRegistrationStore = {
  upsert(input: PushDeviceRegistration): Promise<PushDeviceRegistration>;
  listActiveForUser(userId: string): Promise<PushDeviceRegistration[]>;
  getActiveForDevice(
    userId: string,
    deviceId: string,
  ): Promise<PushDeviceRegistration | null>;
  invalidate(userId: string, deviceId: string): Promise<boolean>;
};

const toDomain = (
  row: typeof pushDeviceRegistrations.$inferSelect,
): PushDeviceRegistration => ({
  userId: row.userId,
  deviceId: row.deviceId,
  platform: row.platform as PushDeviceRegistration['platform'],
  provider: row.provider as PushDeviceRegistration['provider'],
  token: row.token,
});

export function createPushDeviceRegistrationStore(
  db: RepositoryDb,
): PushDeviceRegistrationStore {
  return {
    async upsert(input) {
      const registration = validatePushDeviceRegistration(input);

      return db.transaction(async (tx) => {
        await tx
          .delete(pushDeviceRegistrations)
          .where(
            and(
              eq(pushDeviceRegistrations.provider, registration.provider),
              eq(pushDeviceRegistrations.token, registration.token),
            ),
          );

        const [row] = await tx
          .insert(pushDeviceRegistrations)
          .values({
            userId: registration.userId,
            deviceId: registration.deviceId,
            platform: registration.platform,
            provider: registration.provider,
            token: registration.token,
            invalidatedAt: null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              pushDeviceRegistrations.userId,
              pushDeviceRegistrations.deviceId,
            ],
            set: {
              platform: registration.platform,
              provider: registration.provider,
              token: registration.token,
              invalidatedAt: null,
              updatedAt: new Date(),
            },
          })
          .returning();

        if (!row) throw new Error('push_registration_upsert_failed');
        return toDomain(row);
      });
    },

    async listActiveForUser(userId) {
      const rows = await db
        .select()
        .from(pushDeviceRegistrations)
        .where(
          and(
            eq(pushDeviceRegistrations.userId, userId),
            isNull(pushDeviceRegistrations.invalidatedAt),
          ),
        );
      return rows.map(toDomain);
    },

    async getActiveForDevice(userId, deviceId) {
      const [row] = await db
        .select()
        .from(pushDeviceRegistrations)
        .where(
          and(
            eq(pushDeviceRegistrations.userId, userId),
            eq(pushDeviceRegistrations.deviceId, deviceId),
            isNull(pushDeviceRegistrations.invalidatedAt),
          ),
        )
        .limit(1);
      return row ? toDomain(row) : null;
    },

    async invalidate(userId, deviceId) {
      const rows = await db
        .update(pushDeviceRegistrations)
        .set({ invalidatedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(pushDeviceRegistrations.userId, userId),
            eq(pushDeviceRegistrations.deviceId, deviceId),
            isNull(pushDeviceRegistrations.invalidatedAt),
          ),
        )
        .returning({ id: pushDeviceRegistrations.id });
      return rows.length > 0;
    },
  };
}
