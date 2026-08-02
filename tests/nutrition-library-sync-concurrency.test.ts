import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runDatabaseTests = baseDatabaseUrl ? describe : describe.skip;

const databaseName = 'smart_fitness_backend_nutrition_library_concurrency_test';
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'test-access-secret-00000000000000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'test-refresh-secret-00000000000000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

type AuthEnvelope = {
  user: { id: string };
  device: { id: string };
  accessToken: string;
};

type OperationResult = {
  entityId: string;
  operationType: 'upsert' | 'delete';
  status: 'applied' | 'conflict';
  revision: number;
  idempotencyKey: string;
  payload: Record<string, unknown> | null;
};

type PushResponse = {
  revision: number;
  appliedOperations: OperationResult[];
  conflicts: Array<{
    entityId: string;
    status: string;
    revision: number;
    remoteRevision: number | null;
  }>;
  duplicateIdempotencyKeys: string[];
};

type LibraryRow = {
  name: string;
  revision: string;
  deleted_at: Date | null;
  snapshot: Record<string, unknown>;
};

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

runDatabaseTests('Nutrition library PostgreSQL concurrency', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let email = '';

  beforeAll(async () => {
    if (!adminPool || !pool || !databaseUrl) return;

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);

    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    apps.push(createApp({ config: testConfig }));
  }, 120_000);

  beforeEach(async () => {
    email = `library-concurrency-${randomUUID()}@example.com`;
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    while (apps.length > 0) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };

  const authHeader = (token: string) => ({
    authorization: `Bearer ${token}`,
  });

  const register = async (): Promise<AuthEnvelope> => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Concurrency Test',
        deviceName: 'iPhone A',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const loginSecondDevice = async (): Promise<AuthEnvelope> => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        email,
        password: 'StrongPass123!',
        deviceName: 'Android B',
        platform: 'android',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthEnvelope;
  };

  const payload = (libraryId: string, name: string, updatedAt: string) => ({
    schemaVersion: 1,
    libraryId,
    kind: 'custom',
    name,
    calories: 120,
    protein: 18,
    carbs: 8,
    fats: 2,
    servingSize: 100,
    servingUnit: 'g',
    quantity: '1',
    source: 'custom',
    savedAt: '2026-07-30T00:00:00.000Z',
    updatedAt,
    revision: 1,
  });

  const operation = (input: {
    libraryId: string;
    name?: string;
    operationType?: 'upsert' | 'delete';
    baseRevision: number;
    idempotencyKey: string;
    updatedAt?: string;
  }) => ({
    entityType: 'nutritionLibraryItems',
    entityId: input.libraryId,
    operationType: input.operationType ?? 'upsert',
    baseRevision: input.baseRevision,
    idempotencyKey: input.idempotencyKey,
    ...(input.operationType === 'delete'
      ? {}
      : {
          payload: payload(
            input.libraryId,
            input.name ?? 'Custom food',
            input.updatedAt ?? '2026-07-30T00:01:00.000Z',
          ),
        }),
  });

  const push = async (
    auth: AuthEnvelope,
    clientRevision: number,
    syncOperation: ReturnType<typeof operation>,
  ) => {
    const response = await app().inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: authHeader(auth.accessToken),
      payload: {
        deviceId: auth.device.id,
        clientRevision,
        operations: [syncOperation],
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as PushResponse;
  };

  const loadLibraryRow = async (
    userId: string,
    libraryId: string,
  ): Promise<LibraryRow> => {
    const result = await pool?.query<LibraryRow>(
      `select name, revision::text, deleted_at, snapshot
       from nutrition_library_items
       where user_id = $1 and library_id = $2;`,
      [userId, libraryId],
    );
    const row = result?.rows[0];
    if (!row) throw new Error('Nutrition library row was not materialized');
    return row;
  };

  const countRows = async (table: 'sync_operations' | 'conflicts') => {
    const result = await pool?.query<{ count: string }>(
      `select count(*)::text as count from ${table};`,
    );
    return Number(result?.rows[0]?.count ?? 0);
  };

  it('serializes concurrent create and update-delete races without losing the winning revision', async () => {
    const firstDevice = await register();
    const secondDevice = await loginSecondDevice();
    const libraryId = randomUUID();

    const createA = operation({
      libraryId,
      name: 'Create A',
      baseRevision: 0,
      idempotencyKey: `create-a-${randomUUID()}`,
      updatedAt: '2026-07-30T00:01:00.000Z',
    });
    const createB = operation({
      libraryId,
      name: 'Create B',
      baseRevision: 0,
      idempotencyKey: `create-b-${randomUUID()}`,
      updatedAt: '2026-07-30T00:02:00.000Z',
    });

    const createResults = await Promise.all([
      push(firstDevice, 0, createA),
      push(secondDevice, 0, createB),
    ]);
    const createOperations = createResults.flatMap(
      (result) => result.appliedOperations,
    );
    const appliedCreate = createOperations.find(
      (item) => item.status === 'applied',
    );
    const conflictingCreate = createOperations.find(
      (item) => item.status === 'conflict',
    );

    expect(createOperations.map((item) => item.status).sort()).toEqual([
      'applied',
      'conflict',
    ]);
    expect(appliedCreate?.revision).toBe(1);
    expect(conflictingCreate?.revision).toBe(2);
    expect(createResults.flatMap((result) => result.conflicts)).toHaveLength(1);

    const createdRow = await loadLibraryRow(firstDevice.user.id, libraryId);
    expect(createdRow.revision).toBe('1');
    expect(createdRow.deleted_at).toBeNull();
    expect(createdRow.name).toBe(appliedCreate?.payload?.name);

    const stableUpdate = operation({
      libraryId,
      name: 'Stable update',
      baseRevision: 1,
      idempotencyKey: `stable-update-${randomUUID()}`,
      updatedAt: '2026-07-30T00:03:00.000Z',
    });
    const updateResult = await push(firstDevice, 2, stableUpdate);
    expect(updateResult.appliedOperations[0]).toMatchObject({
      status: 'applied',
      revision: 3,
    });

    const concurrentUpdate = operation({
      libraryId,
      name: 'Concurrent update',
      baseRevision: 3,
      idempotencyKey: `update-race-${randomUUID()}`,
      updatedAt: '2026-07-30T00:04:00.000Z',
    });
    const concurrentDelete = operation({
      libraryId,
      operationType: 'delete',
      baseRevision: 3,
      idempotencyKey: `delete-race-${randomUUID()}`,
    });

    const raceResults = await Promise.all([
      push(firstDevice, 3, concurrentUpdate),
      push(secondDevice, 3, concurrentDelete),
    ]);
    const raceOperations = raceResults.flatMap(
      (result) => result.appliedOperations,
    );
    const raceWinner = raceOperations.find((item) => item.status === 'applied');
    const raceLoser = raceOperations.find((item) => item.status === 'conflict');

    expect(raceOperations.map((item) => item.status).sort()).toEqual([
      'applied',
      'conflict',
    ]);
    expect(raceWinner?.revision).toBe(4);
    expect(raceLoser?.revision).toBe(5);
    expect(raceResults.flatMap((result) => result.conflicts)).toHaveLength(1);

    const finalRow = await loadLibraryRow(firstDevice.user.id, libraryId);
    expect(finalRow.revision).toBe('4');
    if (raceWinner?.operationType === 'delete') {
      expect(finalRow.deleted_at).not.toBeNull();
      expect(finalRow.name).toBe('Stable update');
    } else {
      expect(finalRow.deleted_at).toBeNull();
      expect(finalRow.name).toBe('Concurrent update');
      expect(finalRow.snapshot.name).toBe('Concurrent update');
    }

    const losingOperation =
      raceLoser?.idempotencyKey === concurrentUpdate.idempotencyKey
        ? concurrentUpdate
        : concurrentDelete;
    const losingDevice =
      raceLoser?.idempotencyKey === concurrentUpdate.idempotencyKey
        ? firstDevice
        : secondDevice;
    const replay = await push(losingDevice, 5, losingOperation);

    expect(replay.duplicateIdempotencyKeys).toEqual([
      losingOperation.idempotencyKey,
    ]);
    expect(replay.appliedOperations[0]).toMatchObject({
      status: 'conflict',
      revision: 5,
    });
    expect(replay.conflicts).toHaveLength(0);
    expect(await countRows('sync_operations')).toBe(5);
    expect(await countRows('conflicts')).toBe(2);
  });
});
