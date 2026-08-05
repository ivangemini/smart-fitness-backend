import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportSocialOwnedContent } from '../src/privacy/data-access-export-social-projection.js';
import { DataAccessExportSocialOwnedContentRepository } from '../src/repositories/data-access-export-social-repository.js';
import { socialProfiles } from '../src/schema/social-profiles.js';
import { socialWorkoutPosts } from '../src/schema/social-workout-posts.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_repository_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export Social owned-content repository', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }
    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportSocialOwnedContentRepository(database.db);
  };

  const insertUser = async (input: {
    email: string;
    deletedAt?: Date | null;
  }): Promise<{ id: string; passwordHash: string }> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-${randomUUID()}`;
    await database.db.insert(users).values({
      id,
      email: input.email,
      passwordHash,
      displayName: input.email,
      deletedAt: input.deletedAt ?? null,
    });
    return { id, passwordHash };
  };

  const insertProfile = async (userId: string, username: string) => {
    if (!database) throw new Error('Test database was not initialized');
    await database.db.insert(socialProfiles).values({
      userId,
      username,
      displayName: `${username} Display`,
      bio: `${username} bio`,
      avatarUrl: `https://private.example/${username}.png`,
      visibility: 'private',
      createdAt: new Date('2026-08-01T10:00:00.000Z'),
      updatedAt: new Date('2026-08-02T10:00:00.000Z'),
    });
  };

  const insertPost = async (input: {
    userId: string;
    title: string;
    createdAt: Date;
    deletedAt?: Date | null;
    snapshot?: unknown;
  }): Promise<{ id: string; idempotencyKey: string }> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const idempotencyKey = `post-${randomUUID()}`;
    await database.db.insert(socialWorkoutPosts).values({
      id,
      userId: input.userId,
      sourceWorkoutRevision: 42n,
      snapshotVersion: 1,
      snapshot: (input.snapshot ?? {
        schemaVersion: 1,
        title: input.title,
        durationMinutes: 45,
        exercises: [
          {
            name: 'Bench Press',
            sets: [{ weight: 80, reps: 8, rpe: 8 }],
          },
        ],
        totalVolume: 640,
      }) as never,
      caption: `${input.title} caption`,
      idempotencyKey,
      createdAt: input.createdAt,
      deletedAt: input.deletedAt ?? null,
    });
    return { id, idempotencyKey };
  };

  const waitForBlockedPostRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%social_workout_posts%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Social export did not reach the blocked post read');
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('returns only allowlisted owner profile and active authored posts', async () => {
    const owner = await insertUser({ email: 'owner-social@example.com' });
    const other = await insertUser({ email: 'other-social@example.com' });
    await insertProfile(owner.id, 'owner_social');
    await insertProfile(other.id, 'other_social');
    const ownerPost = await insertPost({
      userId: owner.id,
      title: 'Owner workout',
      createdAt: new Date('2026-08-03T10:00:00.000Z'),
    });
    const otherPost = await insertPost({
      userId: other.id,
      title: 'Other workout',
      createdAt: new Date('2026-08-03T11:00:00.000Z'),
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    const projection = projectDataAccessExportSocialOwnedContent(records);

    expect(projection).toMatchObject({
      schemaVersion: 1,
      sourceId: 'social_profile_and_authored_posts',
      fullSurfaceProjectionAllowed: false,
      profile: {
        username: 'owner_social',
        displayName: 'owner_social Display',
        bio: 'owner_social bio',
        visibility: 'private',
      },
      authoredPosts: [
        {
          title: 'Owner workout',
          caption: 'Owner workout caption',
          totalVolume: 640,
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      ownerPost.id,
      otherPost.id,
      ownerPost.idempotencyKey,
      otherPost.idempotencyKey,
      'other_social',
      'https://private.example/owner_social.png',
      'avatarUrl',
      'sourceWorkoutRevision',
      'idempotencyKey',
      'mediaAssetId',
      'surfaceId',
      'social_relationships_and_account_activity',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('excludes missing or deleted owners and deleted posts', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();

    const deletedOwner = await insertUser({
      email: 'deleted-social@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertProfile(deletedOwner.id, 'deleted_social');
    await insertPost({
      userId: deletedOwner.id,
      title: 'Deleted owner workout',
      createdAt: new Date('2026-08-03T10:00:00.000Z'),
    });
    expect(await repository().loadForUser(deletedOwner.id)).toBeNull();

    const owner = await insertUser({ email: 'tombstone-social@example.com' });
    await insertProfile(owner.id, 'tombstone_social');
    await insertPost({
      userId: owner.id,
      title: 'Deleted post',
      createdAt: new Date('2026-08-03T10:00:00.000Z'),
      deletedAt: new Date('2026-08-04T10:00:00.000Z'),
    });
    const records = await repository().loadForUser(owner.id);
    expect(records?.authoredPosts).toEqual([]);
  });

  it('fails closed on a malformed workout snapshot', async () => {
    const owner = await insertUser({ email: 'invalid-social@example.com' });
    await insertPost({
      userId: owner.id,
      title: 'Invalid workout',
      createdAt: new Date('2026-08-03T10:00:00.000Z'),
      snapshot: {
        schemaVersion: 1,
        title: 'Invalid workout',
        internalSessionId: randomUUID(),
      },
    });

    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );
  });

  it('uses one repeatable-read snapshot for profile and posts', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser({ email: 'snapshot-social@example.com' });
    await insertProfile(owner.id, 'snapshot_social');

    let blocker: PoolClient | null = await pool.connect();
    try {
      await blocker.query('begin;');
      await blocker.query(
        'lock table social_workout_posts in access exclusive mode;',
      );

      const exportPromise = repository().loadForUser(owner.id);
      await waitForBlockedPostRead();
      await blocker.query(
        `insert into social_workout_posts (
           id,
           user_id,
           source_workout_revision,
           snapshot_version,
           snapshot,
           caption,
           idempotency_key,
           created_at
         ) values ($1, $2, 1, 1, $3::jsonb, $4, $5, $6);`,
        [
          randomUUID(),
          owner.id,
          JSON.stringify({
            schemaVersion: 1,
            title: 'Committed after snapshot',
          }),
          'Committed after snapshot caption',
          `snapshot-${randomUUID()}`,
          new Date('2026-08-05T12:00:00.000Z'),
        ],
      );
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const records = await exportPromise;
      expect(records?.authoredPosts).toEqual([]);

      const laterRecords = await repository().loadForUser(owner.id);
      expect(laterRecords?.authoredPosts).toHaveLength(1);
    } finally {
      await releaseLock(blocker);
    }
  });
});
