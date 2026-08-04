import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';

import { createDatabase, type Database } from '../src/db/client.js';
import { conflicts } from '../src/schema/sync/conflicts.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';
import { devices } from '../src/schema/devices.js';
import { weightHistory } from '../src/schema/fitness/weight-history.js';
import { users } from '../src/schema/users.js';
import { createSyncConflictResolutionService } from '../src/services/sync/sync-conflict-resolution-service.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('sync conflict resolution PostgreSQL contract', () => {
  let db: Database;
  let pool: ReturnType<typeof createDatabase>['pool'];
  const createdUsers: string[] = [];

  beforeAll(() => {
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    ({ db, pool } = createDatabase(databaseUrl));
  });

  afterEach(async () => {
    for (const userId of createdUsers.splice(0)) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  afterAll(async () => {
    await pool?.end();
  });

  const seedDeleteConflict = async () => {
    const userId = randomUUID();
    const deviceId = randomUUID();
    const entityId = randomUUID();
    const conflictId = randomUUID();
    const now = new Date('2026-08-04T08:00:00.000Z');
    const remotePayload = {
      id: entityId,
      weight: 70,
      recordedAt: now.toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    createdUsers.push(userId);

    await db.insert(users).values({
      id: userId,
      email: `sync-conflict-${randomUUID()}@example.com`,
      passwordHash: 'hash',
      displayName: 'Sync Conflict Owner',
    });
    await db.insert(devices).values({
      id: deviceId,
      userId,
      deviceName: `conflict-device-${randomUUID()}`,
      platform: 'ios',
      appVersion: '1.0.0',
    });
    await db.insert(weightHistory).values({
      id: entityId,
      userId,
      measuredAt: now,
      value: 70,
      unit: 'kg',
      revision: 8n,
      deviceId,
      updatedBy: userId,
    });
    await db.insert(syncOperations).values({
      userId,
      deviceId,
      entityType: 'weightHistory',
      entityId,
      operationType: 'upsert',
      status: 'applied',
      baseRevision: 7n,
      revision: 8n,
      payload: remotePayload,
      idempotencyKey: `remote:${randomUUID()}`,
      appliedAt: now,
    });
    await db.insert(conflicts).values({
      id: conflictId,
      userId,
      deviceId,
      entityType: 'weightHistory',
      entityId,
      conflictType: 'revision_mismatch',
      status: 'pending',
      baseRevision: 4n,
      localRevision: 4n,
      remoteRevision: 8n,
      localPayload: null,
      remotePayload,
      resolutionStrategy: 'server_wins',
      reason: 'Entity base revision does not match the latest server revision',
      revision: 11n,
    });

    return { userId, deviceId, entityId, conflictId };
  };

  it('persists an atomic chosen tombstone and restart-safe replay', async () => {
    const fixture = await seedDeleteConflict();
    const idempotencyKey = `resolve:${randomUUID()}`;
    const input = {
      deviceId: fixture.deviceId,
      conflictId: fixture.conflictId,
      expectedConflictRevision: 11,
      expectedRemoteRevision: 8,
      choice: 'keep_local' as const,
      idempotencyKey,
    };

    const first = await createSyncConflictResolutionService(db).resolve(
      fixture.userId,
      input,
    );
    const replay = await createSyncConflictResolutionService(db).resolve(
      fixture.userId,
      input,
    );

    expect(first).toMatchObject({
      choice: 'keep_local',
      revision: 12,
      resolvedPayload: null,
      duplicate: false,
    });
    expect(replay).toMatchObject({
      choice: 'keep_local',
      revision: 12,
      duplicate: true,
    });

    const [entity] = await db
      .select()
      .from(weightHistory)
      .where(eq(weightHistory.id, fixture.entityId));
    const [conflict] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, fixture.conflictId));
    const [operation] = await db
      .select()
      .from(syncOperations)
      .where(eq(syncOperations.idempotencyKey, idempotencyKey));

    expect(entity).toMatchObject({
      deletedAt: expect.any(Date),
      revision: 12n,
    });
    expect(conflict).toMatchObject({
      status: 'resolved',
      resolutionStrategy: 'keep_local',
      resolutionIdempotencyKey: idempotencyKey,
      resolutionRequestHash: expect.stringMatching(/^[0-9a-f]{64}$/u),
      resolvedByDeviceId: fixture.deviceId,
      revision: 12n,
      resolvedAt: expect.any(Date),
    });
    expect(operation).toMatchObject({
      entityType: 'weightHistory',
      entityId: fixture.entityId,
      operationType: 'delete',
      status: 'applied',
      baseRevision: 8n,
      revision: 12n,
      payload: null,
      idempotencyKey,
    });
  });

  it('allows exactly one concurrent choice to commit', async () => {
    const fixture = await seedDeleteConflict();
    const service = createSyncConflictResolutionService(db);
    const common = {
      deviceId: fixture.deviceId,
      conflictId: fixture.conflictId,
      expectedConflictRevision: 11,
      expectedRemoteRevision: 8,
    };

    const outcomes = await Promise.allSettled([
      service.resolve(fixture.userId, {
        ...common,
        choice: 'keep_local',
        idempotencyKey: `resolve-local:${randomUUID()}`,
      }),
      service.resolve(fixture.userId, {
        ...common,
        choice: 'keep_remote',
        idempotencyKey: `resolve-remote:${randomUUID()}`,
      }),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === 'rejected'),
    ).toHaveLength(1);
    const rejected = outcomes.find(
      (outcome): outcome is PromiseRejectedResult =>
        outcome.status === 'rejected',
    );
    expect(rejected?.reason).toMatchObject({
      code: 'SYNC_CONFLICT_ALREADY_RESOLVED',
    });

    const [conflict] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, fixture.conflictId));
    const resolutionOperations = await db
      .select()
      .from(syncOperations)
      .where(
        and(
          eq(syncOperations.userId, fixture.userId),
          eq(syncOperations.revision, 12n),
        ),
      );

    expect(conflict?.status).toBe('resolved');
    expect(['keep_local', 'keep_remote']).toContain(
      conflict?.resolutionStrategy,
    );
    expect(resolutionOperations).toHaveLength(1);
  });
});
