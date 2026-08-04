import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { createDatabase, type Database } from '../src/db/client.js';
import { weightHistory } from '../src/schema/fitness/weight-history.js';
import { conflicts } from '../src/schema/sync/conflicts.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';
import { users } from '../src/schema/users.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

type RegisteredAuth = {
  user: { id: string };
  device: { id: string };
  accessToken: string;
};

runTests('sync conflict resolution API against PostgreSQL', () => {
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

  const register = async (): Promise<RegisteredAuth> => {
    const app = createApp({ db });
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `conflict-api-${randomUUID()}@example.com`,
        password: 'Strong-password-123!',
        deviceName: `ios-${randomUUID()}`,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    await app.close();

    expect(response.statusCode).toBe(200);
    const auth = response.json<RegisteredAuth>();
    createdUsers.push(auth.user.id);
    return auth;
  };

  const seedDeleteConflict = async (auth: RegisteredAuth) => {
    const entityId = randomUUID();
    const conflictId = randomUUID();
    const now = new Date('2026-08-04T08:30:00.000Z');
    const remotePayload = {
      id: entityId,
      weight: 70,
      recordedAt: now.toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await db.insert(weightHistory).values({
      id: entityId,
      userId: auth.user.id,
      measuredAt: now,
      value: 70,
      unit: 'kg',
      revision: 8n,
      deviceId: auth.device.id,
      updatedBy: auth.user.id,
    });
    await db.insert(syncOperations).values({
      userId: auth.user.id,
      deviceId: auth.device.id,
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
      userId: auth.user.id,
      deviceId: auth.device.id,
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

    return { conflictId, entityId };
  };

  const resolutionPayload = (
    auth: RegisteredAuth,
    conflictId: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    deviceId: auth.device.id,
    expectedConflictRevision: 11,
    expectedRemoteRevision: 8,
    choice: 'keep_local',
    idempotencyKey: `resolve:${conflictId}`,
    ...overrides,
  });

  const resolve = async (
    auth: RegisteredAuth,
    conflictId: string,
    overrides: Record<string, unknown> = {},
  ) => {
    const app = createApp({ db });
    const response = await app.inject({
      method: 'POST',
      url: `/v1/sync/conflicts/${conflictId}/resolve`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: resolutionPayload(auth, conflictId, overrides),
    });
    await app.close();
    return response;
  };

  it('resolves, replays and exposes the chosen tombstone through pull', async () => {
    const auth = await register();
    const fixture = await seedDeleteConflict(auth);

    const first = await resolve(auth, fixture.conflictId);
    const replay = await resolve(auth, fixture.conflictId);

    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      conflictId: fixture.conflictId,
      entityType: 'weightHistory',
      entityId: fixture.entityId,
      choice: 'keep_local',
      revision: 12,
      resolvedPayload: null,
      duplicate: false,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ revision: 12, duplicate: true });

    const app = createApp({ db });
    const pull = await app.inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: { deviceId: auth.device.id, clientRevision: 11 },
    });
    await app.close();

    expect(pull.statusCode).toBe(200);
    const pullBody = pull.json();
    expect(pullBody).toMatchObject({ revision: 12 });
    expect(pullBody.changedEntities).toContainEqual(
      expect.objectContaining({
        entityType: 'weightHistory',
        entityId: fixture.entityId,
        operationType: 'delete',
        revision: 12,
        payload: null,
      }),
    );
    expect(pullBody.deletedEntities).toContainEqual(
      expect.objectContaining({
        entityType: 'weightHistory',
        entityId: fixture.entityId,
        revision: 12,
      }),
    );
  });

  it('replays one durable effect when the success response is lost after commit', async () => {
    const auth = await register();
    const fixture = await seedDeleteConflict(auth);
    const idempotencyKey = `resolve:${fixture.conflictId}`;
    const app = createApp({ db });
    let dropSuccessResponse = true;
    app.addHook('onSend', async (request, reply, payload) => {
      if (
        dropSuccessResponse &&
        request.method === 'POST' &&
        request.url === `/v1/sync/conflicts/${fixture.conflictId}/resolve` &&
        reply.statusCode === 200
      ) {
        dropSuccessResponse = false;
        throw new Error('simulated post-commit response loss');
      }
      return payload;
    });

    const lostResponse = await app.inject({
      method: 'POST',
      url: `/v1/sync/conflicts/${fixture.conflictId}/resolve`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: resolutionPayload(auth, fixture.conflictId),
    });
    await app.close();

    expect(lostResponse.statusCode).toBe(500);
    const replay = await resolve(auth, fixture.conflictId);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      conflictId: fixture.conflictId,
      entityId: fixture.entityId,
      revision: 12,
      resolvedPayload: null,
      duplicate: true,
    });

    const [storedConflict] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, fixture.conflictId));
    const resolutionOperations = await db
      .select()
      .from(syncOperations)
      .where(
        and(
          eq(syncOperations.userId, auth.user.id),
          eq(syncOperations.idempotencyKey, idempotencyKey),
        ),
      );
    const storedWeights = await db
      .select()
      .from(weightHistory)
      .where(eq(weightHistory.id, fixture.entityId));

    expect(storedConflict).toMatchObject({
      status: 'resolved',
      revision: 12n,
      resolutionIdempotencyKey: idempotencyKey,
      resolvedPayload: null,
    });
    expect(resolutionOperations).toHaveLength(1);
    expect(resolutionOperations[0]).toMatchObject({
      entityId: fixture.entityId,
      operationType: 'delete',
      revision: 12n,
      status: 'applied',
      payload: null,
    });
    expect(storedWeights).toHaveLength(1);
    expect(storedWeights[0]).toMatchObject({
      id: fixture.entityId,
      revision: 12n,
      deletedAt: expect.any(Date),
    });
  });

  it('serializes equivalent delivery across independent instances', async () => {
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    const auth = await register();
    const fixture = await seedDeleteConflict(auth);
    const firstRuntime = createDatabase(databaseUrl);
    const secondRuntime = createDatabase(databaseUrl);
    const firstApp = createApp({ db: firstRuntime.db });
    const secondApp = createApp({ db: secondRuntime.db });
    const request = {
      method: 'POST' as const,
      url: `/v1/sync/conflicts/${fixture.conflictId}/resolve`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: resolutionPayload(auth, fixture.conflictId),
    };

    let responses;
    try {
      responses = await Promise.all([
        firstApp.inject(request),
        secondApp.inject(request),
      ]);
    } finally {
      await Promise.all([
        firstApp.close(),
        secondApp.close(),
        firstRuntime.pool.end(),
        secondRuntime.pool.end(),
      ]);
    }

    const statusCodes = responses.map((response) => response.statusCode);
    expect(statusCodes).toEqual([200, 200]);
    const bodies = responses.map((response) => response.json());
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ revision: 12, duplicate: false }),
        expect.objectContaining({ revision: 12, duplicate: true }),
      ]),
    );

    const idempotencyKey = `resolve:${fixture.conflictId}`;
    const resolutionOperations = await db
      .select()
      .from(syncOperations)
      .where(
        and(
          eq(syncOperations.userId, auth.user.id),
          eq(syncOperations.idempotencyKey, idempotencyKey),
        ),
      );
    const [storedConflict] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, fixture.conflictId));
    const storedWeights = await db
      .select()
      .from(weightHistory)
      .where(eq(weightHistory.id, fixture.entityId));

    expect(resolutionOperations).toHaveLength(1);
    expect(resolutionOperations[0]).toMatchObject({
      entityId: fixture.entityId,
      operationType: 'delete',
      revision: 12n,
      status: 'applied',
      payload: null,
    });
    expect(storedConflict).toMatchObject({
      status: 'resolved',
      revision: 12n,
      resolutionIdempotencyKey: idempotencyKey,
      resolvedPayload: null,
    });
    expect(storedWeights).toHaveLength(1);
    expect(storedWeights[0]).toMatchObject({
      revision: 12n,
      deletedAt: expect.any(Date),
    });
  });

  it('rejects stale and cross-owner resolution attempts', async () => {
    const owner = await register();
    const other = await register();
    const fixture = await seedDeleteConflict(owner);

    const stale = await resolve(owner, fixture.conflictId, {
      expectedConflictRevision: 10,
    });
    const foreign = await resolve(other, fixture.conflictId, {
      deviceId: other.device.id,
      idempotencyKey: `foreign:${fixture.conflictId}`,
    });

    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      error: { code: 'SYNC_CONFLICT_STALE' },
    });
    expect(foreign.statusCode).toBe(404);

    const [conflict] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, fixture.conflictId));
    expect(conflict?.status).toBe('pending');
  });

  it('requires authentication and an owned device', async () => {
    const owner = await register();
    const other = await register();
    const fixture = await seedDeleteConflict(owner);

    const app = createApp({ db });
    const unauthenticated = await app.inject({
      method: 'POST',
      url: `/v1/sync/conflicts/${fixture.conflictId}/resolve`,
      payload: {
        deviceId: owner.device.id,
        expectedConflictRevision: 11,
        expectedRemoteRevision: 8,
        choice: 'keep_local',
        idempotencyKey: `unauthenticated:${fixture.conflictId}`,
      },
    });
    await app.close();

    const wrongDevice = await resolve(owner, fixture.conflictId, {
      deviceId: other.device.id,
      idempotencyKey: `wrong-device:${fixture.conflictId}`,
    });

    expect(unauthenticated.statusCode).toBe(401);
    expect(wrongDevice.statusCode).toBe(403);
    expect(wrongDevice.json()).toMatchObject({
      error: { code: 'SYNC_OWNERSHIP_VIOLATION' },
    });
  });
});
