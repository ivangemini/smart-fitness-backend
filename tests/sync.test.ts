import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import { conflicts } from '../src/schema/sync/conflicts.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runSyncTests = baseDatabaseUrl ? describe : describe.skip;
const syncDatabaseName = 'smart_fitness_backend_sync_test';
const syncDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (syncDatabaseUrl) syncDatabaseUrl.pathname = `/${syncDatabaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const authSecrets = {
  access: 'test-access-secret-00000000000000000000000000000001',
  refresh: 'test-refresh-secret-00000000000000000000000000000002',
};

process.env.AUTH_ACCESS_TOKEN_SECRET = authSecrets.access;
process.env.AUTH_REFRESH_TOKEN_SECRET = authSecrets.refresh;
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

type AuthEnvelope = {
  user: { id: string; email: string };
  device: { id: string; userId: string };
  accessToken: string;
};

type SyncOperationResponse = {
  id: string;
  entityType: string;
  entityId: string;
  operationType: 'upsert' | 'delete';
  status: 'applied' | 'conflict';
  baseRevision: number | null;
  revision: number;
  idempotencyKey: string;
  payload: Record<string, unknown> | null;
  error: Record<string, unknown> | null;
  appliedAt: string | null;
};

type SyncPushResponse = {
  revision: number;
  appliedOperations: SyncOperationResponse[];
  conflicts: Array<{
    id: string;
    entityType: string;
    entityId: string;
    status: string;
    baseRevision: number | null;
    remoteRevision: number | null;
    revision: number;
  }>;
  duplicateIdempotencyKeys: string[];
  serverTimestamp: string;
};

type SyncPullResponse = {
  revision: number;
  changedEntities: SyncOperationResponse[];
  deletedEntities: Array<
    Pick<
      SyncOperationResponse,
      'id' | 'entityType' | 'entityId' | 'revision' | 'idempotencyKey' | 'appliedAt'
    >
  >;
  conflicts: SyncPushResponse['conflicts'];
  metadata: {
    deviceId: string;
    clientRevision: number;
    lastSuccessfulSync: string | null;
    pendingConflicts: number;
  };
  serverTimestamp: string;
};

type SyncStatusResponse = {
  serverRevision: number;
  pendingConflicts: number;
  lastSuccessfulSync: string | null;
  serverTimestamp: string;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: syncDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

const readJson = <T>(
  response: Awaited<ReturnType<ReturnType<typeof createApp>['inject']>>,
): T => response.json() as T;

runSyncTests('sync api 1.0', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const syncPool = syncDatabaseUrl
    ? new Pool({ connectionString: syncDatabaseUrl.toString() })
    : null;
  let currentEmail = '';

  beforeAll(async () => {
    if (!adminPool || !syncPool || !syncDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [syncDatabaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${syncDatabaseName};`);
    }
    await syncPool.query('drop schema if exists public cascade; create schema public;');
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: syncDatabaseUrl.toString() },
      stdio: 'inherit',
    });
    apps.push(createApp({ config: testConfig }));
  }, 120_000);

  beforeEach(async () => {
    currentEmail = `sync-${randomUUID()}@example.com`;
    await syncPool?.query(
      'truncate conflicts, sync_operations, weight_history, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    while (apps.length > 0) await apps.pop()?.close();
    await syncPool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Sync test app was not initialized');
    return instance;
  };

  const authHeader = (token?: string) =>
    token ? { authorization: `Bearer ${token}` } : undefined;

  const register = async (email = currentEmail): Promise<AuthEnvelope> => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Sync User',
        deviceName: 'iPhone 15',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(201);
    return readJson<AuthEnvelope>(response);
  };

  const push = (token: string | undefined, payload: unknown) =>
    app().inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: authHeader(token),
      payload,
    });

  const pull = (token: string, payload: unknown) =>
    app().inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: authHeader(token),
      payload,
    });

  const status = (token: string) =>
    app().inject({
      method: 'GET',
      url: '/v1/sync/status',
      headers: authHeader(token),
    });

  const weightOperation = (input: {
    entityId?: string;
    baseRevision?: number;
    idempotencyKey?: string;
    weight?: number;
    payload?: Record<string, unknown>;
  } = {}) => {
    const entityId = input.entityId ?? randomUUID();
    const recordedAt = '2026-07-24T10:00:00.000Z';
    return {
      entityType: 'weight_history',
      entityId,
      operationType: 'upsert' as const,
      baseRevision: input.baseRevision ?? 0,
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
      payload:
        input.payload ??
        {
          id: entityId,
          weight: input.weight ?? 71,
          recordedAt,
          createdAt: recordedAt,
          updatedAt: recordedAt,
        },
    };
  };

  const deleteOperation = (entityId = randomUUID(), baseRevision = 0) => ({
    entityType: 'weight_history',
    entityId,
    operationType: 'delete' as const,
    baseRevision,
    idempotencyKey: randomUUID(),
  });

  const operationCount = async (userId: string): Promise<number> => {
    const db = (app() as unknown as { db: Database }).db;
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(syncOperations)
      .where(eq(syncOperations.userId, userId));
    return rows[0]?.count ?? 0;
  };

  const conflictCount = async (userId: string): Promise<number> => {
    const db = (app() as unknown as { db: Database }).db;
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conflicts)
      .where(eq(conflicts.userId, userId));
    return rows[0]?.count ?? 0;
  };

  it('pushes, materializes, pulls and reports a revisioned entity', async () => {
    const auth = await register();
    const operation = weightOperation();
    const pushResponse = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation],
    });
    const pushed = readJson<SyncPushResponse>(pushResponse);

    expect(pushResponse.statusCode).toBe(200);
    expect(pushed).toMatchObject({ revision: 1, conflicts: [] });
    expect(pushed.appliedOperations).toEqual([
      expect.objectContaining({
        entityId: operation.entityId,
        entityType: 'weight_history',
        status: 'applied',
        revision: 1,
      }),
    ]);
    expect(await operationCount(auth.user.id)).toBe(1);

    const pullResponse = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const pulled = readJson<SyncPullResponse>(pullResponse);
    expect(pullResponse.statusCode).toBe(200);
    expect(pulled.revision).toBe(1);
    expect(pulled.changedEntities).toHaveLength(1);
    expect(pulled.deletedEntities).toHaveLength(0);
    expect(pulled.metadata).toMatchObject({
      deviceId: auth.device.id,
      clientRevision: 0,
      pendingConflicts: 0,
    });

    const statusResponse = await status(auth.accessToken);
    const currentStatus = readJson<SyncStatusResponse>(statusResponse);
    expect(statusResponse.statusCode).toBe(200);
    expect(currentStatus.serverRevision).toBe(1);
    expect(currentStatus.pendingConflicts).toBe(0);
    expect(currentStatus.lastSuccessfulSync).toBeTruthy();
  });

  it('returns a delete tombstone through pull', async () => {
    const auth = await register();
    const entityId = randomUUID();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [deleteOperation(entityId)],
    });
    expect(response.statusCode).toBe(200);

    const pulled = readJson<SyncPullResponse>(
      await pull(auth.accessToken, {
        deviceId: auth.device.id,
        clientRevision: 0,
      }),
    );
    expect(pulled.deletedEntities).toEqual([
      expect.objectContaining({ entityId, entityType: 'weight_history', revision: 1 }),
    ]);
  });

  it('replays the same idempotency key but rejects different content', async () => {
    const auth = await register();
    const idempotencyKey = randomUUID();
    const operation = weightOperation({ idempotencyKey });
    const batch = {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation],
    };

    const first = readJson<SyncPushResponse>(await push(auth.accessToken, batch));
    const secondResponse = await push(auth.accessToken, batch);
    const second = readJson<SyncPushResponse>(secondResponse);
    expect(secondResponse.statusCode).toBe(200);
    expect(second.revision).toBe(first.revision);
    expect(second.appliedOperations[0]?.id).toBe(first.appliedOperations[0]?.id);
    expect(second.duplicateIdempotencyKeys).toEqual([idempotencyKey]);
    expect(await operationCount(auth.user.id)).toBe(1);

    const mismatched = await push(auth.accessToken, {
      ...batch,
      operations: [
        weightOperation({
          entityId: operation.entityId,
          idempotencyKey,
          weight: 69,
        }),
      ],
    });
    expect(mismatched.statusCode).toBe(409);
    expect(readJson<{ error: { code: string } }>(mismatched).error.code).toBe(
      'SYNC_IDEMPOTENCY_KEY_REUSE',
    );
  });

  it('creates a conflict only for a stale revision of the same entity', async () => {
    const auth = await register();
    const original = weightOperation();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [original],
    });

    const stale = weightOperation({
      entityId: original.entityId,
      baseRevision: 0,
      weight: 72,
    });
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [stale],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.revision).toBe(2);
    expect(body.appliedOperations[0]).toMatchObject({ status: 'conflict', revision: 2 });
    expect(body.conflicts).toEqual([
      expect.objectContaining({
        entityId: original.entityId,
        baseRevision: 0,
        remoteRevision: 1,
        status: 'pending',
      }),
    ]);
    expect(await conflictCount(auth.user.id)).toBe(1);

    const currentStatus = readJson<SyncStatusResponse>(await status(auth.accessToken));
    expect(currentStatus.pendingConflicts).toBe(1);
  });

  it('returns applied and conflicting operations together in one batch', async () => {
    const auth = await register();
    const original = weightOperation();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [original],
    });

    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [
        weightOperation(),
        weightOperation({ entityId: original.entityId, baseRevision: 0, weight: 73 }),
      ],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.revision).toBe(3);
    expect(body.appliedOperations.map((operation) => operation.status)).toEqual([
      'applied',
      'conflict',
    ]);
    expect(body.conflicts).toHaveLength(1);
  });

  it('enforces device and payload ownership', async () => {
    const ownerA = await register(`owner-a-${randomUUID()}@example.com`);
    const ownerB = await register(`owner-b-${randomUUID()}@example.com`);

    const foreignDevice = await push(ownerA.accessToken, {
      deviceId: ownerB.device.id,
      clientRevision: 0,
      operations: [weightOperation()],
    });
    expect(foreignDevice.statusCode).toBe(403);
    expect(readJson<{ error: { code: string } }>(foreignDevice).error.code).toBe(
      'SYNC_OWNERSHIP_VIOLATION',
    );

    const ownershipPayload = await push(ownerA.accessToken, {
      deviceId: ownerA.device.id,
      clientRevision: 0,
      operations: [
        weightOperation({
          payload: { userId: ownerB.user.id },
        }),
      ],
    });
    expect(ownershipPayload.statusCode).toBe(403);
    expect(readJson<{ error: { code: string } }>(ownershipPayload).error.code).toBe(
      'SYNC_OWNERSHIP_VIOLATION',
    );
  });

  it('rejects invalid batches, unsupported entities and ahead revisions', async () => {
    const auth = await register();
    const duplicateKey = randomUUID();
    const duplicateBatch = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [
        weightOperation({ idempotencyKey: duplicateKey }),
        weightOperation({ idempotencyKey: duplicateKey }),
      ],
    });
    expect(duplicateBatch.statusCode).toBe(400);
    expect(readJson<{ error: { code: string } }>(duplicateBatch).error.code).toBe(
      'SYNC_DUPLICATE_IDEMPOTENCY_KEY',
    );

    const unsupported = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [
        {
          entityType: 'future_entity',
          entityId: randomUUID(),
          operationType: 'upsert',
          baseRevision: 0,
          idempotencyKey: randomUUID(),
          payload: { schemaVersion: 1 },
        },
      ],
    });
    expect(unsupported.statusCode).toBe(422);
    expect(readJson<{ error: { code: string } }>(unsupported).error.code).toBe(
      'SYNC_UNSUPPORTED_ENTITY_TYPE',
    );

    const ahead = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [weightOperation()],
    });
    expect(ahead.statusCode).toBe(409);
    expect(readJson<{ error: { code: string } }>(ahead).error.code).toBe(
      'SYNC_REVISION_MISMATCH',
    );
  });

  it('requires authentication', async () => {
    const response = await push(undefined, {
      deviceId: randomUUID(),
      clientRevision: 0,
      operations: [weightOperation()],
    });
    expect(response.statusCode).toBe(401);
  });
});
