import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';
import { conflicts } from '../src/schema/sync/conflicts.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runSyncTests = baseDatabaseUrl ? describe : describe.skip;

const syncDatabaseName = 'smart_fitness_backend_sync_test';
const syncDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (syncDatabaseUrl) {
  syncDatabaseUrl.pathname = `/${syncDatabaseName}`;
}

if (adminDatabaseUrl) {
  adminDatabaseUrl.pathname = '/postgres';
}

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
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    createdAt: string;
    updatedAt: string;
  };
  device: {
    id: string;
    userId: string;
    deviceName: string;
    platform: string;
    appVersion: string;
    lastSeenAt: string;
  };
  session: {
    id: string;
    userId: string;
    deviceId: string;
    expiresAt: string;
    revokedAt: string | null;
  };
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
};

type SyncPushResponse = {
  revision: number;
  appliedOperations: Array<{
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
    createdAt: string;
    updatedAt: string;
  }>;
  conflicts: Array<{
    id: string;
    userId: string;
    deviceId: string | null;
    entityType: string;
    entityId: string;
    conflictType: string;
    status: string;
    baseRevision: number | null;
    localRevision: number | null;
    remoteRevision: number | null;
    localPayload: Record<string, unknown> | null;
    remotePayload: Record<string, unknown> | null;
    resolvedPayload: Record<string, unknown> | null;
    resolutionStrategy: string | null;
    reason: string | null;
    detectedAt: string;
    resolvedAt: string | null;
    revision: number;
  }>;
  duplicateIdempotencyKeys: string[];
  serverTimestamp: string;
};

type SyncPullResponse = {
  revision: number;
  changedEntities: SyncPushResponse['appliedOperations'];
  deletedEntities: Array<
    Pick<
      SyncPushResponse['appliedOperations'][number],
      | 'id'
      | 'entityType'
      | 'entityId'
      | 'revision'
      | 'idempotencyKey'
      | 'appliedAt'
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
) => response.json() as T;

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
    if (!adminPool || !syncPool || !syncDatabaseUrl) {
      return;
    }

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [syncDatabaseName],
    );

    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${syncDatabaseName};`);
    }

    await syncPool.query(
      'drop schema if exists public cascade; create schema public;',
    );

    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: syncDatabaseUrl.toString(),
      },
      stdio: 'inherit',
    });

    apps.push(createApp({ config: testConfig }));
  }, 120000);

  beforeEach(async () => {
    currentEmail = `sync-${randomUUID()}@example.com`;
    if (!syncPool) {
      return;
    }

    await syncPool.query(
      'truncate conflicts, sync_operations, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }

    await syncPool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) {
      throw new Error('Sync test app was not initialized');
    }
    return instance;
  };

  const authHeader = (token?: string) =>
    token ? { authorization: `Bearer ${token}` } : undefined;

  const register = async (
    overrides: Partial<{
      email: string;
      deviceName: string;
      platform: string;
      appVersion: string;
    }> = {},
  ) => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: overrides.email ?? currentEmail,
        password: 'StrongPass123!',
        displayName: 'Sync User',
        deviceName: overrides.deviceName ?? 'iPhone 15',
        platform: overrides.platform ?? 'ios',
        appVersion: overrides.appVersion ?? '1.0.0',
      },
    });

    return readJson<AuthEnvelope>(response);
  };

  const push = (token: string, payload: unknown) =>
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

  const operation = (overrides: Partial<Record<string, unknown>> = {}) => ({
    entityType: 'workout_session',
    entityId: randomUUID(),
    operationType: 'upsert',
    baseRevision: 0,
    idempotencyKey: randomUUID(),
    payload: {
      name: 'Morning workout',
      ...overrides,
    },
  });

  const deleteOperation = (
    overrides: Partial<Record<string, unknown>> = {},
  ) => ({
    entityType: 'weight_history',
    entityId: randomUUID(),
    operationType: 'delete',
    baseRevision: 0,
    idempotencyKey: randomUUID(),
    ...overrides,
  });

  const operationCount = async (userId: string) => {
    const db = (app() as unknown as { db: Database }).db;
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(syncOperations)
      .where(eq(syncOperations.userId, userId));
    return rows[0]?.count ?? 0;
  };

  const conflictCount = async (userId: string) => {
    const db = (app() as unknown as { db: Database }).db;
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conflicts)
      .where(eq(conflicts.userId, userId));
    return rows[0]?.count ?? 0;
  };

  it('accepts authenticated push and stores an applied operation', async () => {
    const auth = await register();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.revision).toBe(1);
    expect(body.appliedOperations).toHaveLength(1);
    expect(body.appliedOperations[0]?.status).toBe('applied');
    expect(body.conflicts).toHaveLength(0);
    expect(await operationCount(auth.user.id)).toBe(1);
  });

  it('accepts authenticated delete push and records a tombstone', async () => {
    const auth = await register();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [deleteOperation()],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.appliedOperations[0]?.operationType).toBe('delete');
    expect(body.appliedOperations[0]?.status).toBe('applied');
  });

  it('accepts pull after push and returns the changed entity', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });

    const response = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const body = readJson<SyncPullResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.revision).toBe(1);
    expect(body.changedEntities).toHaveLength(1);
    expect(body.deletedEntities).toHaveLength(0);
  });

  it('returns delete tombstones on pull after a delete push', async () => {
    const auth = await register();
    const del = deleteOperation();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [del],
    });

    const response = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const body = readJson<SyncPullResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.deletedEntities).toHaveLength(1);
    expect(body.deletedEntities[0]?.entityType).toBe('weight_history');
  });

  it('returns sync status after a successful push', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });

    const response = await status(auth.accessToken);
    const body = readJson<SyncStatusResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.serverRevision).toBe(1);
    expect(body.pendingConflicts).toBe(0);
    expect(body.lastSuccessfulSync).toBeTruthy();
    expect(new Date(body.serverTimestamp).toISOString()).toBe(
      body.serverTimestamp,
    );
  });

  it('returns empty pull results when already synchronized', async () => {
    const auth = await register();
    const response = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const body = readJson<SyncPullResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.revision).toBe(0);
    expect(body.changedEntities).toHaveLength(0);
    expect(body.deletedEntities).toHaveLength(0);
    expect(body.conflicts).toHaveLength(0);
  });

  it('rejects duplicate push requests without creating extra rows', async () => {
    const auth = await register();
    const body = {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    };

    const first = readJson<SyncPushResponse>(
      await push(auth.accessToken, body),
    );
    const secondResponse = await push(auth.accessToken, body);
    const second = readJson<SyncPushResponse>(secondResponse);

    expect(first.appliedOperations[0]?.id).toBe(
      second.appliedOperations[0]?.id,
    );
    expect(second.duplicateIdempotencyKeys).toHaveLength(1);
    expect(await operationCount(auth.user.id)).toBe(1);
  });

  it('rejects duplicate idempotencyKey inside one batch', async () => {
    const auth = await register();
    const key = randomUUID();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [
        { ...operation(), idempotencyKey: key },
        { ...operation(), idempotencyKey: key, entityId: randomUUID() },
      ],
    });

    expect(response.statusCode).toBe(400);
    expect(readJson<{ error: { code: string } }>(response).error.code).toBe(
      'SYNC_DUPLICATE_IDEMPOTENCY_KEY',
    );
  });

  it('rejects a client revision that is ahead of the server revision', async () => {
    const auth = await register();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [operation({ baseRevision: 1 })],
    });

    expect(response.statusCode).toBe(409);
    expect(readJson<{ error: { code: string } }>(response).error.code).toBe(
      'SYNC_REVISION_MISMATCH',
    );
  });

  it('rejects ownership violations when a device belongs to another user', async () => {
    const ownerA = await register({
      email: `owner-a-${randomUUID()}@example.com`,
    });
    const ownerB = await register({
      email: `owner-b-${randomUUID()}@example.com`,
    });

    const response = await push(ownerA.accessToken, {
      deviceId: ownerB.device.id,
      clientRevision: 0,
      operations: [operation()],
    });

    expect(response.statusCode).toBe(403);
    expect(readJson<{ error: { code: string } }>(response).error.code).toBe(
      'SYNC_OWNERSHIP_VIOLATION',
    );
  });

  it('creates a conflict when the operation base revision is stale', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });

    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [{ ...operation(), baseRevision: 0 }],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.conflicts).toHaveLength(1);
    expect(body.appliedOperations[0]?.status).toBe('conflict');
    expect(await conflictCount(auth.user.id)).toBe(1);
  });

  it('returns conflict records on pull after a conflicting push', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [{ ...operation(), baseRevision: 0 }],
    });

    const response = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const body = readJson<SyncPullResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.conflicts).toHaveLength(1);
    expect(body.conflicts[0]?.status).toBe('pending');
  });

  it('tracks pending conflicts in status', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [{ ...operation(), baseRevision: 0 }],
    });

    const response = await status(auth.accessToken);
    const body = readJson<SyncStatusResponse>(response);

    expect(body.pendingConflicts).toBe(1);
  });

  it('returns metadata with deviceId and clientRevision on pull', async () => {
    const auth = await register();
    const response = await pull(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
    });
    const body = readJson<SyncPullResponse>(response);

    expect(body.metadata.deviceId).toBe(auth.device.id);
    expect(body.metadata.clientRevision).toBe(0);
  });

  it('returns a stable ISO timestamp in push responses', async () => {
    const auth = await register();
    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(new Date(body.serverTimestamp).toISOString()).toBe(
      body.serverTimestamp,
    );
  });

  const invalidCases: Array<{
    name: string;
    route: 'push' | 'pull';
    expectedStatus: number;
    expectedCode: string;
    buildPayload: (deviceId: string) => unknown;
  }> = [
    {
      name: 'push rejects a missing deviceId',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: () => ({ clientRevision: 0, operations: [operation()] }),
    },
    {
      name: 'push rejects an invalid deviceId',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: () => ({
        deviceId: 'bad',
        clientRevision: 0,
        operations: [operation()],
      }),
    },
    {
      name: 'push rejects a missing operations array',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({ deviceId, clientRevision: 0 }),
    },
    {
      name: 'push rejects an empty operations array',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [],
      }),
    },
    {
      name: 'push rejects a negative clientRevision',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: -1,
        operations: [operation()],
      }),
    },
    {
      name: 'push rejects an invalid entityType',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), entityType: '' }],
      }),
    },
    {
      name: 'push rejects an invalid entityId',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), entityId: 'bad' }],
      }),
    },
    {
      name: 'push rejects an invalid operationType',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), operationType: 'patch' }],
      }),
    },
    {
      name: 'push rejects a negative baseRevision',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), baseRevision: -1 }],
      }),
    },
    {
      name: 'push rejects a missing idempotencyKey',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [
          {
            entityType: 'workout_session',
            entityId: randomUUID(),
            operationType: 'upsert',
            baseRevision: 0,
          },
        ],
      }),
    },
    {
      name: 'push rejects an empty idempotencyKey',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), idempotencyKey: '   ' }],
      }),
    },
    {
      name: 'push rejects an invalid payload type',
      route: 'push',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), payload: ['not-an-object'] }],
      }),
    },
    {
      name: 'push rejects ownership fields inside the payload',
      route: 'push',
      expectedStatus: 403,
      expectedCode: 'SYNC_OWNERSHIP_VIOLATION',
      buildPayload: (deviceId) => ({
        deviceId,
        clientRevision: 0,
        operations: [{ ...operation(), payload: { userId: randomUUID() } }],
      }),
    },
    {
      name: 'pull rejects a missing deviceId',
      route: 'pull',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: () => ({ clientRevision: 0 }),
    },
    {
      name: 'pull rejects an invalid deviceId',
      route: 'pull',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: () => ({ deviceId: 'bad', clientRevision: 0 }),
    },
    {
      name: 'pull rejects a negative clientRevision',
      route: 'pull',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      buildPayload: (deviceId) => ({ deviceId, clientRevision: -1 }),
    },
  ] as const;

  it.each(invalidCases)(
    '$name',
    async ({ route, expectedStatus, expectedCode, buildPayload }) => {
      const auth = await register();
      const invalidResponse =
        route === 'push'
          ? await push(auth.accessToken, buildPayload(auth.device.id))
          : await pull(auth.accessToken, buildPayload(auth.device.id));

      expect(invalidResponse.statusCode).toBe(expectedStatus);
      expect(
        readJson<{ error: { code: string } }>(invalidResponse).error.code,
      ).toBe(expectedCode);
    },
  );

  it('returns the same revision after a repeated idempotent push', async () => {
    const auth = await register();
    const body = {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    };

    const first = readJson<SyncPushResponse>(
      await push(auth.accessToken, body),
    );
    const second = readJson<SyncPushResponse>(
      await push(auth.accessToken, body),
    );

    expect(first.revision).toBe(second.revision);
    expect(first.appliedOperations[0]?.id).toBe(
      second.appliedOperations[0]?.id,
    );
  });

  it('returns pending conflicts and applied data together after a mixed push', async () => {
    const auth = await register();
    await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [operation()],
    });

    const response = await push(auth.accessToken, {
      deviceId: auth.device.id,
      clientRevision: 1,
      operations: [
        { ...operation(), baseRevision: 1 },
        { ...operation(), baseRevision: 0 },
      ],
    });
    const body = readJson<SyncPushResponse>(response);

    expect(response.statusCode).toBe(200);
    expect(body.appliedOperations).toHaveLength(2);
    expect(body.conflicts).toHaveLength(1);
  });
});
