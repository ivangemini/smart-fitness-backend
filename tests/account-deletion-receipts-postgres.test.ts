import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import { AppError } from '../src/lib/errors.js';
import {
  ACCOUNT_DELETION_RECEIPT_TTL_MS,
  createAccountDeletionReceiptService,
  type AccountDeletionReceiptStatusDto,
} from '../src/services/auth/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_account_deletion_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'account-deletion-access-secret-0000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'account-deletion-refresh-secret-000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: 'account-deletion-test',
};

type AuthResponse = {
  user: { id: string; email: string };
  accessToken: string;
};

type DeletionResponse = {
  success: true;
  deletion: AccountDeletionReceiptStatusDto;
};

type StatusResponse = {
  deletion: AccountDeletionReceiptStatusDto;
};

const createStatusSecret = (): string =>
  Buffer.from(`${randomUUID()}${randomUUID()}`, 'utf8').toString('base64url');

runTests('durable account deletion receipts against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let app: ReturnType<typeof createApp>;

  const db = (): Database => (app as unknown as { db: Database }).db;

  beforeAll(async () => {
    if (!adminPool || !pool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    app = createApp({ config: testConfig });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      'truncate account_deletion_receipts, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    if (app) await app.close();
    await pool?.end();
    if (adminPool) {
      await adminPool.query(
        `drop database if exists "${databaseName}" with (force);`,
      );
      await adminPool.end();
    }
  });

  const register = async (label: string): Promise<AuthResponse> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${label}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: label,
        deviceName: 'iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthResponse;
  };

  const readStatus = async (
    requestId: string,
    statusSecret: string,
  ): Promise<Awaited<ReturnType<typeof app.inject>>> =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/account-deletion/status',
      payload: { requestId, statusSecret },
    });

  it('persists completed confirmation after the account and session are gone', async () => {
    const user = await register('completed');
    const requestId = randomUUID();
    const statusSecret = createStatusSecret();

    const deletion = await app.inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: {
        password: 'StrongPass123!',
        requestId,
        statusSecret,
      },
    });
    expect(deletion.statusCode).toBe(200);
    expect((deletion.json() as DeletionResponse).deletion).toMatchObject({
      schemaVersion: 1,
      requestId,
      status: 'completed',
      blockerCode: null,
    });

    const oldSession = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
    });
    expect(oldSession.statusCode).toBe(401);

    const status = await readStatus(requestId, statusSecret);
    expect(status.statusCode).toBe(200);
    expect((status.json() as StatusResponse).deletion).toMatchObject({
      requestId,
      status: 'completed',
      blockerCode: null,
    });

    const receipt = await pool!.query<{
      owner_user_id: string | null;
      status: string;
      completed_at: Date | null;
    }>(
      `select owner_user_id, status, completed_at
       from account_deletion_receipts where request_id = $1;`,
      [requestId],
    );
    expect(receipt.rows[0]).toMatchObject({
      owner_user_id: null,
      status: 'completed',
    });
    expect(receipt.rows[0]?.completed_at).toBeInstanceOf(Date);
  });

  it('does not reveal a receipt to a wrong status secret', async () => {
    const user = await register('secret');
    const requestId = randomUUID();
    const statusSecret = createStatusSecret();
    await createAccountDeletionReceiptService(db(), {
      prepareAccountDeletion: async () => {
        throw new AppError(
          503,
          'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
          'injected cleanup failure',
        );
      },
    }).deleteAccount({
      userId: user.user.id,
      password: 'StrongPass123!',
      requestId,
      statusSecret,
    }).catch(() => undefined);

    const response = await readStatus(requestId, createStatusSecret());
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_ACCOUNT_DELETION_RECEIPT_NOT_FOUND' },
    });
  });

  it('records cleanup blockers without deleting the user', async () => {
    const user = await register('blocked');
    const requestId = randomUUID();
    const statusSecret = createStatusSecret();
    const service = createAccountDeletionReceiptService(db(), {
      prepareAccountDeletion: async () => {
        throw new AppError(
          503,
          'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
          'injected cleanup failure',
        );
      },
    });

    await expect(
      service.deleteAccount({
        userId: user.user.id,
        password: 'StrongPass123!',
        requestId,
        statusSecret,
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
    });

    expect(await service.getStatus({ requestId, statusSecret })).toMatchObject({
      status: 'blocked',
      blockerCode: 'private_media_cleanup_incomplete',
    });
    const existing = await pool!.query<{ count: string }>(
      'select count(*)::text as count from users where id = $1;',
      [user.user.id],
    );
    expect(existing.rows[0]?.count).toBe('1');
  });

  it('rolls back database deletion, records the blocker, and succeeds on replay', async () => {
    const user = await register('rollback');
    const requestId = randomUUID();
    const statusSecret = createStatusSecret();
    const service = createAccountDeletionReceiptService(db());

    await pool!.query(`
      create or replace function fail_account_deletion_test()
      returns trigger language plpgsql as $$
      begin
        raise exception 'injected account deletion failure';
      end;
      $$;
      create trigger fail_account_deletion_test_trigger
      before delete on users
      for each row execute function fail_account_deletion_test();
    `);

    await expect(
      service.deleteAccount({
        userId: user.user.id,
        password: 'StrongPass123!',
        requestId,
        statusSecret,
      }),
    ).rejects.toMatchObject({ code: 'AUTH_ACCOUNT_DELETION_INCOMPLETE' });
    expect(await service.getStatus({ requestId, statusSecret })).toMatchObject({
      status: 'blocked',
      blockerCode: 'database_deletion_incomplete',
    });
    const existing = await pool!.query<{ count: string }>(
      'select count(*)::text as count from users where id = $1;',
      [user.user.id],
    );
    expect(existing.rows[0]?.count).toBe('1');

    await pool!.query(`
      drop trigger fail_account_deletion_test_trigger on users;
      drop function fail_account_deletion_test();
    `);
    await expect(
      service.deleteAccount({
        userId: user.user.id,
        password: 'StrongPass123!',
        requestId,
        statusSecret,
      }),
    ).resolves.toMatchObject({ status: 'completed', blockerCode: null });
  });

  it('expires status access after the bounded receipt lifetime', async () => {
    const user = await register('expiry');
    const requestId = randomUUID();
    const statusSecret = createStatusSecret();
    const createdAt = new Date('2026-08-04T12:00:00.000Z');
    const blockedService = createAccountDeletionReceiptService(db(), {
      now: () => createdAt,
      prepareAccountDeletion: async () => {
        throw new AppError(503, 'UPSTREAM_UNAVAILABLE', 'injected');
      },
    });
    await blockedService
      .deleteAccount({
        userId: user.user.id,
        password: 'StrongPass123!',
        requestId,
        statusSecret,
      })
      .catch(() => undefined);

    const expiredService = createAccountDeletionReceiptService(db(), {
      now: () =>
        new Date(createdAt.getTime() + ACCOUNT_DELETION_RECEIPT_TTL_MS + 1),
    });
    await expect(
      expiredService.getStatus({ requestId, statusSecret }),
    ).rejects.toMatchObject({
      code: 'AUTH_ACCOUNT_DELETION_RECEIPT_EXPIRED',
    });
  });
});
