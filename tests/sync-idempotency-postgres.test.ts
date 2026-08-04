import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { createDatabase, type Database } from '../src/db/client.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';
import { users } from '../src/schema/users.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const recordedAt = '2026-08-04T10:00:00.000Z';

type RegisteredAuth = {
  user: { id: string };
  device: { id: string };
  accessToken: string;
};

type SyncPushBody = {
  revision: number;
  appliedOperations: Array<{ id: string }>;
  duplicateIdempotencyKeys: string[];
};

runTests('sync idempotency against PostgreSQL', () => {
  let db: Database;
  let pool: ReturnType<typeof createDatabase>['pool'];
  let app: ReturnType<typeof createApp>;
  const createdUsers: string[] = [];

  beforeAll(() => {
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    ({ db, pool } = createDatabase(databaseUrl));
    app = createApp({ db });
  });

  afterEach(async () => {
    for (const userId of createdUsers.splice(0)) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  const register = async (): Promise<RegisteredAuth> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `sync-idempotency-${randomUUID()}@example.com`,
        password: 'Strong-password-123!',
        deviceName: `ios-${randomUUID()}`,
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });

    expect(response.statusCode).toBe(200);
    const auth = response.json<RegisteredAuth>();
    createdUsers.push(auth.user.id);
    return auth;
  };

  const buildOperation = ({
    idempotencyKey,
    entityId = randomUUID(),
    calories = 2200,
  }: {
    idempotencyKey: string;
    entityId?: string;
    calories?: number;
  }) => ({
    entityType: 'nutritionTargets',
    entityId,
    operationType: 'upsert',
    baseRevision: 0,
    idempotencyKey,
    payload: {
      schemaVersion: 1,
      id: entityId,
      calories,
      protein: 160,
      carbs: 250,
      fats: 70,
      effectiveFrom: recordedAt,
      createdAt: recordedAt,
    },
  });

  const push = async (auth: RegisteredAuth, operation: unknown) =>
    app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        deviceId: auth.device.id,
        clientRevision: 0,
        operations: [operation],
      },
    });

  const listOperations = async (userId: string, idempotencyKey: string) =>
    db
      .select()
      .from(syncOperations)
      .where(
        and(
          eq(syncOperations.userId, userId),
          eq(syncOperations.idempotencyKey, idempotencyKey),
        ),
      );

  it('replays the same request without another durable effect', async () => {
    const auth = await register();
    const idempotencyKey = `sync:${randomUUID()}`;
    const operation = buildOperation({ idempotencyKey });

    const first = await push(auth, operation);
    const replay = await push(auth, operation);
    const firstBody = first.json<SyncPushBody>();
    const replayBody = replay.json<SyncPushBody>();

    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replayBody.revision).toBe(firstBody.revision);
    expect(replayBody.appliedOperations[0]?.id).toBe(
      firstBody.appliedOperations[0]?.id,
    );
    expect(replayBody.duplicateIdempotencyKeys).toEqual([idempotencyKey]);
    expect(await listOperations(auth.user.id, idempotencyKey)).toHaveLength(1);
  });

  it('rejects the same key with a different request', async () => {
    const auth = await register();
    const idempotencyKey = `sync:${randomUUID()}`;
    const entityId = randomUUID();

    const first = await push(
      auth,
      buildOperation({ idempotencyKey, entityId, calories: 2200 }),
    );
    const mismatch = await push(
      auth,
      buildOperation({ idempotencyKey, entityId, calories: 2300 }),
    );

    expect(first.statusCode).toBe(200);
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json()).toMatchObject({
      error: { code: 'SYNC_IDEMPOTENCY_KEY_REUSE' },
    });
    expect(await listOperations(auth.user.id, idempotencyKey)).toHaveLength(1);
  });

  it('allows different users to use the same key independently', async () => {
    const firstUser = await register();
    const secondUser = await register();
    const idempotencyKey = `shared:${randomUUID()}`;

    const first = await push(
      firstUser,
      buildOperation({ idempotencyKey, entityId: randomUUID() }),
    );
    const second = await push(
      secondUser,
      buildOperation({ idempotencyKey, entityId: randomUUID() }),
    );

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(
      await listOperations(firstUser.user.id, idempotencyKey),
    ).toHaveLength(1);
    expect(
      await listOperations(secondUser.user.id, idempotencyKey),
    ).toHaveLength(1);
  });

  it('serializes concurrent identical delivery to one operation', async () => {
    const auth = await register();
    const idempotencyKey = `concurrent:${randomUUID()}`;
    const operation = buildOperation({ idempotencyKey });

    const responses = await Promise.all([
      push(auth, operation),
      push(auth, operation),
    ]);

    expect(responses.every((response) => response.statusCode === 200)).toBe(
      true,
    );
    const bodies = responses.map((response) => response.json<SyncPushBody>());
    expect(
      new Set(bodies.map((body) => body.appliedOperations[0]?.id)).size,
    ).toBe(1);
    expect(
      bodies.filter((body) =>
        body.duplicateIdempotencyKeys.includes(idempotencyKey),
      ),
    ).toHaveLength(1);
    expect(await listOperations(auth.user.id, idempotencyKey)).toHaveLength(1);
  });
});
