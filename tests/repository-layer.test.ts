import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { createRepositoryLayer } from '../src/repositories/index.js';
import {
  ConflictRepositoryError,
  NotFoundRepositoryError,
  UnauthorizedRepositoryError,
  ValidationRepositoryError,
} from '../src/lib/repository-errors.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runRepoTests = baseDatabaseUrl ? describe : describe.skip;

const repoDatabaseName = 'smart_fitness_backend_repo_test';
const repoDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (repoDatabaseUrl) {
  repoDatabaseUrl.pathname = `/${repoDatabaseName}`;
}

if (adminDatabaseUrl) {
  adminDatabaseUrl.pathname = '/postgres';
}

runRepoTests('repository layer 1.0', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const repoPool = repoDatabaseUrl
    ? new Pool({ connectionString: repoDatabaseUrl.toString() })
    : null;
  let database: ReturnType<typeof createDatabase> | null = null;
  let repositories: ReturnType<typeof createRepositoryLayer> | null = null;

  beforeAll(async () => {
    if (!adminPool || !repoPool || !repoDatabaseUrl) {
      return;
    }

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [repoDatabaseName],
    );

    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${repoDatabaseName};`);
    }

    await repoPool.query(
      'drop schema if exists public cascade; create schema public;',
    );

    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: repoDatabaseUrl.toString(),
      },
      stdio: 'inherit',
    });

    database = createDatabase(repoDatabaseUrl.toString());
    repositories = createRepositoryLayer(database.db);
  }, 120000);

  beforeEach(async () => {
    if (!repoPool) {
      return;
    }

    await repoPool.query(
      'truncate sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await repoPool?.end();
    await adminPool?.end();
  });

  const repo = () => {
    if (!repositories) {
      throw new Error('Repository test harness was not initialized');
    }

    return repositories;
  };

  const createUserFixture = async (
    overrides: Partial<{
      email: string;
      displayName: string | null;
      avatarUrl: string | null;
      passwordHash: string;
    }> = {},
  ) => {
    const user = await repo().users.createUser({
      email: overrides.email ?? `user-${randomUUID()}@example.com`,
      passwordHash: overrides.passwordHash ?? 'hash-1',
      displayName: overrides.displayName ?? 'Alice',
      avatarUrl: overrides.avatarUrl ?? null,
    });

    return user;
  };

  const createDeviceFixture = async (
    userId: string,
    overrides: Partial<{
      deviceName: string;
      platform: string;
      appVersion: string;
    }> = {},
  ) => {
    const device = await repo().devices.registerDevice({
      userId,
      deviceName: overrides.deviceName ?? `device-${randomUUID()}`,
      platform: overrides.platform ?? 'ios',
      appVersion: overrides.appVersion ?? '1.0.0',
    });

    return device;
  };

  const createSessionFixture = async (
    userId: string,
    deviceId: string,
    overrides: Partial<{
      id: string;
      refreshTokenHash: string;
      expiresAt: Date;
    }> = {},
  ) => {
    const session = await repo().sessions.createSession({
      id: overrides.id ?? randomUUID(),
      userId,
      deviceId,
      refreshTokenHash: overrides.refreshTokenHash ?? `refresh-${randomUUID()}`,
      expiresAt: overrides.expiresAt ?? new Date(Date.now() + 60 * 60 * 1000),
    });

    return session;
  };

  it('creates a user', async () => {
    const user = await createUserFixture({
      email: `USER-${randomUUID()}@EXAMPLE.COM`,
    });

    expect(user.email).toBe(user.email.toLowerCase());
    expect(user.displayName).toBe('Alice');
    expect(user.deletedAt).toBeNull();
    expect(user.revision).toBe(1n);
  });

  it('loads a user by id', async () => {
    const user = await createUserFixture();

    const loaded = await repo().users.getById(user.id);

    expect(loaded?.id).toBe(user.id);
    expect(loaded?.email).toBe(user.email);
  });

  it('loads a user by email', async () => {
    const user = await createUserFixture();

    const loaded = await repo().users.getByEmail(user.email);

    expect(loaded?.id).toBe(user.id);
  });

  it('rejects duplicate email registration', async () => {
    const email = `duplicate-${randomUUID()}@example.com`;
    await createUserFixture({ email });

    await expect(
      repo().users.createUser({
        email,
        passwordHash: 'hash-2',
        displayName: 'Duplicate',
      }),
    ).rejects.toMatchObject<Partial<ConflictRepositoryError>>({
      code: 'REPOSITORY_CONFLICT',
    });
  });

  it('updates a user and increments revision', async () => {
    const user = await createUserFixture();
    const updated = await repo().users.update(user.id, {
      displayName: 'Alice Updated',
      avatarUrl: 'https://example.com/avatar.png',
      expectedRevision: user.revision,
    });

    expect(updated.displayName).toBe('Alice Updated');
    expect(updated.avatarUrl).toBe('https://example.com/avatar.png');
    expect(updated.revision).toBe(user.revision + 1n);
  });

  it('rejects user updates with a stale revision', async () => {
    const user = await createUserFixture();

    await expect(
      repo().users.update(user.id, {
        displayName: 'Stale Update',
        expectedRevision: user.revision + 1n,
      }),
    ).rejects.toMatchObject<Partial<ConflictRepositoryError>>({
      code: 'REPOSITORY_CONFLICT',
    });
  });

  it('soft deletes a user and hides it from default lookups', async () => {
    const user = await createUserFixture();

    const deleted = await repo().users.softDelete(user.id, {
      expectedRevision: user.revision,
    });
    const visible = await repo().users.getById(user.id);
    const raw = await repo().users.getById(user.id, { includeDeleted: true });

    expect(deleted.deletedAt).not.toBeNull();
    expect(visible).toBeNull();
    expect(raw?.deletedAt).not.toBeNull();
  });

  it('rejects soft delete for a missing user', async () => {
    await expect(repo().users.softDelete(randomUUID())).rejects.toMatchObject<
      Partial<NotFoundRepositoryError>
    >({
      code: 'REPOSITORY_NOT_FOUND',
    });
  });

  it('registers a device', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);

    expect(device.userId).toBe(user.id);
    expect(device.deletedAt).toBeNull();
    expect(device.revision).toBe(1n);
  });

  it('upserts a device on the unique user/device/platform key', async () => {
    const user = await createUserFixture();
    const first = await createDeviceFixture(user.id, {
      deviceName: 'iPhone',
      platform: 'ios',
      appVersion: '1.0.0',
    });
    const beforeSeenAt = first.lastSeenAt;

    const upserted = await repo().devices.registerDevice({
      userId: user.id,
      deviceName: 'iPhone',
      platform: 'ios',
      appVersion: '1.0.1',
    });

    expect(upserted.id).toBe(first.id);
    expect(upserted.appVersion).toBe('1.0.1');
    expect(upserted.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      beforeSeenAt.getTime(),
    );
    expect(upserted.revision).toBeGreaterThanOrEqual(first.revision);
  });

  it('lists user devices with pagination', async () => {
    const user = await createUserFixture();
    const first = await createDeviceFixture(user.id, {
      deviceName: 'First',
      appVersion: '1.0.0',
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await createDeviceFixture(user.id, {
      deviceName: 'Second',
      appVersion: '1.0.0',
    });

    const page = await repo().devices.listUserDevices(user.id, {
      limit: 1,
      offset: 0,
    });

    expect(page.total).toBe(2);
    expect(page.limit).toBe(1);
    expect(page.items).toHaveLength(1);
    expect([first.id, second.id]).toContain(page.items[0]?.id);
  });

  it('rejects invalid pagination limits', async () => {
    const user = await createUserFixture();

    await expect(
      repo().devices.listUserDevices(user.id, { limit: 0 }),
    ).rejects.toMatchObject<Partial<ValidationRepositoryError>>({
      code: 'REPOSITORY_VALIDATION_ERROR',
    });
  });

  it('updates device last seen and app version', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const previous = device.lastSeenAt;

    const updated = await repo().devices.updateLastSeen(device.id, {
      appVersion: '1.0.1',
      expectedRevision: device.revision,
    });

    expect(updated.appVersion).toBe('1.0.1');
    expect(updated.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      previous.getTime(),
    );
    expect(updated.revision).toBe(device.revision + 1n);
  });

  it('rejects last seen updates for a missing device', async () => {
    await expect(
      repo().devices.updateLastSeen(randomUUID()),
    ).rejects.toMatchObject<Partial<NotFoundRepositoryError>>({
      code: 'REPOSITORY_NOT_FOUND',
    });
  });

  it('revokes a device with soft delete semantics', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);

    const revoked = await repo().devices.revoke(device.id, {
      expectedRevision: device.revision,
    });
    const visible = await repo().devices.getById(device.id);

    expect(revoked.deletedAt).not.toBeNull();
    expect(visible).toBeNull();
  });

  it('creates a session', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const session = await createSessionFixture(user.id, device.id);

    expect(session.userId).toBe(user.id);
    expect(session.revokedAt).toBeNull();
    expect(session.revision).toBe(1n);
  });

  it('loads a session by id', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const session = await createSessionFixture(user.id, device.id);

    const loaded = await repo().sessions.getSession(session.id);

    expect(loaded?.id).toBe(session.id);
    expect(loaded?.refreshTokenHash).toBe(session.refreshTokenHash);
  });

  it('rotates refresh tokens', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const session = await createSessionFixture(user.id, device.id);

    const rotated = await repo().sessions.rotateRefreshToken(session.id, {
      refreshTokenHash: `refresh-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      expectedRefreshTokenHash: session.refreshTokenHash,
      expectedRevision: session.revision,
    });

    expect(rotated.refreshTokenHash).not.toBe(session.refreshTokenHash);
    expect(rotated.revision).toBe(session.revision + 1n);
  });

  it('rejects stale refresh token rotations', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const session = await createSessionFixture(user.id, device.id);

    await expect(
      repo().sessions.rotateRefreshToken(session.id, {
        refreshTokenHash: `refresh-${randomUUID()}`,
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
        expectedRefreshTokenHash: 'stale-token',
      }),
    ).rejects.toMatchObject<Partial<UnauthorizedRepositoryError>>({
      code: 'REPOSITORY_UNAUTHORIZED',
    });
  });

  it('revokes a session', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const session = await createSessionFixture(user.id, device.id);

    const revoked = await repo().sessions.revokeSession(session.id, {
      expectedRevision: session.revision,
    });

    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.revision).toBe(session.revision + 1n);
  });

  it('rejects revoking a missing session', async () => {
    await expect(
      repo().sessions.revokeSession(randomUUID()),
    ).rejects.toMatchObject<Partial<NotFoundRepositoryError>>({
      code: 'REPOSITORY_NOT_FOUND',
    });
  });

  it('revokes all active sessions for a user', async () => {
    const user = await createUserFixture();
    const device = await createDeviceFixture(user.id);
    const first = await createSessionFixture(user.id, device.id);
    const second = await createSessionFixture(user.id, device.id);
    const third = await createSessionFixture(user.id, device.id);

    const revokedCount = await repo().sessions.revokeAllSessions(user.id);
    const revokedSessions = await Promise.all([
      repo().sessions.getSession(first.id),
      repo().sessions.getSession(second.id),
      repo().sessions.getSession(third.id),
    ]);

    expect(revokedCount).toBe(3);
    expect(
      revokedSessions.every((session) => session?.revokedAt !== null),
    ).toBe(true);
  });

  it('commits multi-repository transactions', async () => {
    const email = `tx-${randomUUID()}@example.com`;

    await repo().runInTransaction(async (tx) => {
      const user = await tx.users.createUser({
        email,
        passwordHash: 'hash-tx',
        displayName: 'Tx User',
      });
      const device = await tx.devices.registerDevice({
        userId: user.id,
        deviceName: 'Tx Device',
        platform: 'android',
        appVersion: '1.0.0',
      });
      await tx.sessions.createSession({
        id: randomUUID(),
        userId: user.id,
        deviceId: device.id,
        refreshTokenHash: `refresh-${randomUUID()}`,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
    });

    const persisted = await repo().users.getByEmail(email, {
      includeDeleted: true,
    });
    expect(persisted).not.toBeNull();
  });

  it('rolls back multi-repository transactions', async () => {
    const email = `rollback-${randomUUID()}@example.com`;

    await expect(
      repo().runInTransaction(async (tx) => {
        const user = await tx.users.createUser({
          email,
          passwordHash: 'hash-tx',
          displayName: 'Tx User',
        });
        await tx.devices.registerDevice({
          userId: user.id,
          deviceName: 'Tx Device',
          platform: 'ios',
          appVersion: '1.0.0',
        });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    const persisted = await repo().users.getByEmail(email, {
      includeDeleted: true,
    });
    expect(persisted).toBeNull();
  });
});
