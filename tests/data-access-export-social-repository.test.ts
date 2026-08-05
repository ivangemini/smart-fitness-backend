import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-projection.js';
import { DataAccessExportSocialRepository } from '../src/repositories/data-access-export-social-repository.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from '../src/schema/social-graph.js';
import { socialNotifications } from '../src/schema/social-notifications.js';
import { socialProfiles } from '../src/schema/social-profiles.js';
import { socialWorkoutComments } from '../src/schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../src/schema/social-workout-posts.js';
import { socialWorkoutReactions } from '../src/schema/social-workout-reactions.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_repository_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export social repository', () => {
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
    await pool?.query(
      'truncate social_notifications, social_workout_comments, social_workout_reactions, social_workout_posts, social_blocks, social_follow_requests, social_follows, social_profiles, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportSocialRepository(database.db);
  };

  const insertUser = async (
    username: string,
    options: { deletedAt?: Date | null; privateProfile?: boolean } = {},
  ) => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-${randomUUID()}`;
    await database.db.insert(users).values({
      id,
      email: `${username}@example.com`,
      passwordHash,
      displayName: username,
      deletedAt: options.deletedAt ?? null,
    });
    await database.db.insert(socialProfiles).values({
      userId: id,
      username,
      displayName: `${username} Display`,
      bio: `${username} private bio`,
      avatarUrl: `https://example.com/${username}-private-avatar.png`,
      visibility: options.privateProfile ? 'private' : 'public',
    });
    return { id, passwordHash, username };
  };

  const insertPost = async (userId: string, title: string, deletedAt?: Date) => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(socialWorkoutPosts).values({
      id,
      userId,
      sourceWorkoutRevision: 1n,
      snapshotVersion: 1,
      snapshot: {
        schemaVersion: 1,
        title,
        durationMinutes: 45,
        exercises: [
          { name: 'Bench Press', sets: [{ weight: 80, reps: 8 }] },
        ],
        totalVolume: 640,
      },
      caption: `${title} caption`,
      idempotencyKey: `post-${randomUUID()}`,
      createdAt: new Date('2026-08-05T08:00:00.000Z'),
      deletedAt: deletedAt ?? null,
    });
    return id;
  };

  const waitForBlockedProfileRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%social_profiles%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Export repository did not reach the blocked profile read');
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('returns only allowlisted owner social data', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser('owner_user', { privateProfile: true });
    const followed = await insertUser('followed_user', {
      privateProfile: true,
    });
    const follower = await insertUser('follower_user', {
      privateProfile: true,
    });
    const blocked = await insertUser('blocked_user', {
      privateProfile: true,
    });
    const incomingBlocker = await insertUser('incoming_blocker', {
      privateProfile: true,
    });

    await database.db.insert(socialFollows).values([
      { followerUserId: owner.id, followedUserId: followed.id },
      { followerUserId: follower.id, followedUserId: owner.id },
    ]);
    await database.db.insert(socialFollowRequests).values([
      { requesterUserId: owner.id, targetUserId: blocked.id },
      { requesterUserId: followed.id, targetUserId: owner.id },
    ]);
    await database.db.insert(socialBlocks).values([
      { blockerUserId: owner.id, blockedUserId: blocked.id },
      { blockerUserId: incomingBlocker.id, blockedUserId: owner.id },
    ]);

    const ownerPostId = await insertPost(owner.id, 'Owner workout');
    const otherPostId = await insertPost(followed.id, 'Other workout');
    await insertPost(
      owner.id,
      'Deleted owner workout',
      new Date('2026-08-05T09:00:00.000Z'),
    );

    await database.db.insert(socialWorkoutReactions).values([
      { postId: ownerPostId, userId: follower.id },
      { postId: otherPostId, userId: owner.id },
    ]);
    const incomingCommentId = randomUUID();
    await database.db.insert(socialWorkoutComments).values([
      {
        id: incomingCommentId,
        postId: ownerPostId,
        userId: follower.id,
        body: 'Incoming private comment body',
        idempotencyKey: `comment-${randomUUID()}`,
      },
      {
        postId: otherPostId,
        userId: owner.id,
        body: 'Owner authored comment',
        idempotencyKey: `comment-${randomUUID()}`,
      },
    ]);
    const notificationId = randomUUID();
    await database.db.insert(socialNotifications).values({
      id: notificationId,
      userId: owner.id,
      actorUserId: follower.id,
      type: 'workout_comment',
      postId: ownerPostId,
      commentId: incomingCommentId,
      dedupeKey: `notification-${randomUUID()}`,
      readAt: new Date('2026-08-05T10:00:00.000Z'),
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    const projection = projectDataAccessExportSocial(records);

    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'social_relationships_and_account_activity',
      profile: { username: 'owner_user', visibility: 'private' },
      following: [{ counterparty: { username: 'followed_user' } }],
      followers: [{ counterparty: { username: 'follower_user' } }],
      sentFollowRequests: [
        { counterparty: { username: 'blocked_user' } },
      ],
      receivedFollowRequests: [
        { counterparty: { username: 'followed_user' } },
      ],
      blocksByYou: [{ counterparty: { username: 'blocked_user' } }],
      authoredPosts: [
        {
          title: 'Owner workout',
          receivedReactionCount: 1,
          receivedCommentCount: 1,
        },
      ],
      authoredReactions: [
        { targetPostAuthor: { username: 'followed_user' } },
      ],
      authoredComments: [
        {
          targetPostAuthor: { username: 'followed_user' },
          body: 'Owner authored comment',
        },
      ],
      notifications: [
        {
          actor: { username: 'follower_user' },
          type: 'workout_comment',
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      followed.id,
      follower.id,
      blocked.id,
      incomingBlocker.id,
      incomingBlocker.username,
      owner.passwordHash,
      followed.passwordHash,
      notificationId,
      incomingCommentId,
      otherPostId,
      ownerPostId,
      'Incoming private comment body',
      'followed_user private bio',
      'followed_user-private-avatar',
      'sourceWorkoutSessionId',
      'sourceWorkoutRevision',
      'mediaAssetId',
      'idempotencyKey',
      'dedupeKey',
      'discoverableReason',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('excludes missing and deleted owners', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();
    const deleted = await insertUser('deleted_owner', {
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    expect(await repository().loadForUser(deleted.id)).toBeNull();
  });

  it('uses one repeatable-read snapshot across social tables', async () => {
    if (!pool || !database) {
      throw new Error('Test database was not initialized');
    }
    const owner = await insertUser('snapshot_owner');
    const other = await insertUser('snapshot_other');

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query('lock table social_profiles in access exclusive mode;');

    const loadPromise = repository().loadForUser(owner.id);
    await waitForBlockedProfileRead();
    await database.db.insert(socialFollows).values({
      followerUserId: owner.id,
      followedUserId: other.id,
    });
    await releaseLock(blocker);
    blocker = null;

    const records = await loadPromise;
    expect(records?.following).toEqual([]);
  });
});
