import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { createDatabase, type Database } from '../src/db/client.js';
import { nutritionTargets } from '../src/schema/fitness/nutrition-targets.js';
import { weightHistory } from '../src/schema/fitness/weight-history.js';
import { conflicts } from '../src/schema/sync/conflicts.js';
import { syncOperations } from '../src/schema/sync/sync-operations.js';
import { users } from '../src/schema/users.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const recordedAt = '2026-08-04T10:30:00.000Z';

type RegisteredAuth = {
  user: { id: string };
  device: { id: string };
  accessToken: string;
};

runTests('sync transaction rollback against PostgreSQL', () => {
  let db: Database;
  let pool: ReturnType<typeof createDatabase>['pool'];
  let app: ReturnType<typeof createApp>;
  const createdUsers: string[] = [];

  const dropFailureTriggers = async () => {
    await pool.query(
      'drop trigger if exists test_fail_sync_operation_insert on sync_operations;',
    );
    await pool.query(
      'drop function if exists test_fail_sync_operation_insert();',
    );
    await pool.query(
      'drop trigger if exists test_fail_conflict_resolution on conflicts;',
    );
    await pool.query(
      'drop function if exists test_fail_conflict_resolution();',
    );
  };

  beforeAll(async () => {
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    ({ db, pool } = createDatabase(databaseUrl));
    app = createApp({ db });
    await dropFailureTriggers();
  });

  afterEach(async () => {
    await dropFailureTriggers();
    for (const userId of createdUsers.splice(0)) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  afterAll(async () => {
    await app?.close();
    await dropFailureTriggers();
    await pool?.end();
  });

  const register = async (): Promise<RegisteredAuth> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `sync-rollback-${randomUUID()}@example.com`,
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

  const installOperationFailureTrigger = async () => {
    await pool.query(`
      create or replace function test_fail_sync_operation_insert()
      returns trigger
      language plpgsql
      as $$
      begin
        if new.idempotency_key like 'rollback-push:%' then
          raise exception 'test failure before sync operation persistence';
        end if;
        return new;
      end;
      $$;

      create trigger test_fail_sync_operation_insert
      before insert on sync_operations
      for each row
      execute function test_fail_sync_operation_insert();
    `);
  };

  const installConflictFailureTrigger = async () => {
    await pool.query(`
      create or replace function test_fail_conflict_resolution()
      returns trigger
      language plpgsql
      as $$
      begin
        if new.resolution_idempotency_key like 'rollback-resolution:%' then
          raise exception 'test failure before conflict completion';
        end if;
        return new;
      end;
      $$;

      create trigger test_fail_conflict_resolution
      before update on conflicts
      for each row
      execute function test_fail_conflict_resolution();
    `);
  };

  it('rolls back a routed mutation when operation persistence fails', async () => {
    const auth = await register();
    const entityId = randomUUID();
    const idempotencyKey = `rollback-push:${randomUUID()}`;
    const payload = {
      deviceId: auth.device.id,
      clientRevision: 0,
      operations: [
        {
          entityType: 'nutritionTargets',
          entityId,
          operationType: 'upsert',
          baseRevision: 0,
          idempotencyKey,
          payload: {
            schemaVersion: 1,
            id: entityId,
            calories: 2200,
            protein: 160,
            carbs: 250,
            fats: 70,
            effectiveFrom: recordedAt,
            createdAt: recordedAt,
          },
        },
      ],
    };

    await installOperationFailureTrigger();
    const failed = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload,
    });

    expect(failed.statusCode).toBe(500);
    expect(
      await db
        .select()
        .from(nutritionTargets)
        .where(eq(nutritionTargets.id, entityId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.userId, auth.user.id),
            eq(syncOperations.idempotencyKey, idempotencyKey),
          ),
        ),
    ).toHaveLength(0);

    const failedStatus = await app.inject({
      method: 'GET',
      url: '/v1/sync/status',
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(failedStatus.json()).toMatchObject({ serverRevision: 0 });

    await dropFailureTriggers();
    const retry = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload,
    });

    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toMatchObject({ revision: 1 });
  });

  it('rolls back domain deletion and operation creation when conflict completion fails', async () => {
    const auth = await register();
    const entityId = randomUUID();
    const conflictId = randomUUID();
    const idempotencyKey = `rollback-resolution:${randomUUID()}`;
    const now = new Date(recordedAt);
    const remotePayload = {
      id: entityId,
      weight: 70,
      recordedAt,
      createdAt: recordedAt,
      updatedAt: recordedAt,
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

    const payload = {
      deviceId: auth.device.id,
      expectedConflictRevision: 11,
      expectedRemoteRevision: 8,
      choice: 'keep_local',
      idempotencyKey,
    };

    await installConflictFailureTrigger();
    const failed = await app.inject({
      method: 'POST',
      url: `/v1/sync/conflicts/${conflictId}/resolve`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload,
    });

    expect(failed.statusCode).toBe(500);
    const [entityAfterFailure] = await db
      .select()
      .from(weightHistory)
      .where(eq(weightHistory.id, entityId));
    const [conflictAfterFailure] = await db
      .select()
      .from(conflicts)
      .where(eq(conflicts.id, conflictId));
    const failedOperations = await db
      .select()
      .from(syncOperations)
      .where(eq(syncOperations.idempotencyKey, idempotencyKey));

    expect(entityAfterFailure).toMatchObject({
      deletedAt: null,
      revision: 8n,
    });
    expect(conflictAfterFailure).toMatchObject({
      status: 'pending',
      revision: 11n,
      resolutionIdempotencyKey: null,
      resolvedAt: null,
    });
    expect(failedOperations).toHaveLength(0);

    const failedStatus = await app.inject({
      method: 'GET',
      url: '/v1/sync/status',
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(failedStatus.json()).toMatchObject({ serverRevision: 11 });

    await dropFailureTriggers();
    const retry = await app.inject({
      method: 'POST',
      url: `/v1/sync/conflicts/${conflictId}/resolve`,
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload,
    });

    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toMatchObject({ revision: 12, duplicate: false });
  });
});
