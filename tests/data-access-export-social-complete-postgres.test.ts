import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
} from '../src/privacy/data-access-export-social-activity-source-plan.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-complete-projection.js';
import { DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS } from '../src/privacy/data-access-export-social-relationship-source-plan.js';
import { DataAccessExportSocialCompleteRepository } from '../src/repositories/data-access-export-social-complete-repository.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from '../src/schema/social-graph.js';
import { socialModerationRestrictions } from '../src/schema/social-moderation-restrictions.js';
import { socialProfiles } from '../src/schema/social-profiles.js';
import { socialWorkoutComments } from '../src/schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../src/schema/social-workout-posts.js';
import { socialWorkoutReactions } from '../src/schema/social-workout-reactions.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_complete_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('complete Social data-access export PostgreSQL source', () => {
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
    return new DataAccessExportSocialCompleteRepository(database.db);
  };

  const insertUser = async (label: string) => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-${randomUUID()}`;
    await database.db.insert(users).values({
      id,
      email: `${label}@example.com`,
      passwordHash,
      displayName: label,
    });
    return { id, passwordHash };
  };

  const insertProfile = async (
    userId: string,
    username: string,
    visibility: 'public' | 'private',
  ) => {
    if (!database) throw new Error('Test database was not initialized');
    await database.db.insert(socialProfiles).values({
      userId,
      username,
      displayName: `${username} Display`,
      bio: `${username} bio`,
      avatarUrl: `https://private.example/${username}.png`,
      visibility,
    });
  };

  const insertPost = async (
    userId: string,
    title: string,
    deletedAt: Date | null = null,
  ) => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const idempotencyKey = `post-${randomUUID()}`;
    await database.db.insert(socialWorkoutPosts).values({
      id,
      userId,
      sourceWorkoutRevision: 1n,
      snapshotVersion: 1,
      snapshot: { schemaVersion: 1, title },
      caption: `${title} caption`,
      idempotencyKey,
      deletedAt,
    });
    return { id, idempotencyKey };
  };

  const addOwnerActivity = async (
    userId: string,
    postId: string,
    body: string,
  ) => {
    if (!database) throw new Error('Test database was not initialized');
    await database.db.insert(socialWorkoutReactions).values({
      postId,
      userId,
    });
    await database.db.insert(socialWorkoutComments).values({
      postId,
      userId,
      body,
      idempotencyKey: `comment-${randomUUID()}`,
    });
  };

  it('exports only owner-scoped reviewed rows and readable-target activity', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser('owner-social-complete');
    const publicTarget = await insertUser('public-target');
    const followedPrivate = await insertUser('followed-private');
    const privateTarget = await insertUser('private-target');
    const blockedTarget = await insertUser('blocked-target');
    const moderatedTarget = await insertUser('moderated-target');
    const other = await insertUser('other-social-complete');

    await insertProfile(owner.id, 'owner_complete', 'private');
    await insertProfile(publicTarget.id, 'public_target', 'public');
    await insertProfile(followedPrivate.id, 'followed_private', 'private');
    await insertProfile(privateTarget.id, 'private_target', 'private');
    await insertProfile(blockedTarget.id, 'blocked_target', 'public');
    await insertProfile(moderatedTarget.id, 'moderated_target', 'public');
    await insertProfile(other.id, 'other_complete', 'public');

    const ownerPost = await insertPost(owner.id, 'Owner post');
    const publicPost = await insertPost(publicTarget.id, 'Public post');
    const followedPrivatePost = await insertPost(
      followedPrivate.id,
      'Followed private post',
    );
    const privatePost = await insertPost(privateTarget.id, 'Private post');
    const blockedPost = await insertPost(blockedTarget.id, 'Blocked post');
    const moderatedPost = await insertPost(
      moderatedTarget.id,
      'Moderated post',
    );
    const deletedPost = await insertPost(
      publicTarget.id,
      'Deleted post',
      new Date('2026-08-08T01:00:00.000Z'),
    );

    await database.db.insert(socialFollows).values([
      { followerUserId: owner.id, followedUserId: followedPrivate.id },
      { followerUserId: other.id, followedUserId: owner.id },
    ]);
    await database.db.insert(socialFollowRequests).values([
      { requesterUserId: owner.id, targetUserId: privateTarget.id },
      { requesterUserId: other.id, targetUserId: owner.id },
    ]);
    await database.db.insert(socialBlocks).values([
      { blockerUserId: owner.id, blockedUserId: blockedTarget.id },
      { blockerUserId: other.id, blockedUserId: owner.id },
    ]);
    await database.db.insert(socialModerationRestrictions).values({
      targetType: 'workout_post',
      targetUserId: moderatedTarget.id,
      postId: moderatedPost.id,
      targetKey: `workout_post:${moderatedPost.id}`,
      hiddenBy: 'moderator@test',
      hiddenReason: 'policy_violation',
    });

    await addOwnerActivity(owner.id, ownerPost.id, 'self comment');
    await addOwnerActivity(owner.id, publicPost.id, 'public comment');
    await addOwnerActivity(
      owner.id,
      followedPrivatePost.id,
      'followed-visible-private-comment',
    );
    await addOwnerActivity(
      owner.id,
      privatePost.id,
      'unfollowed-private-only-comment',
    );
    await addOwnerActivity(owner.id, blockedPost.id, 'blocked-only-comment');
    await addOwnerActivity(
      owner.id,
      moderatedPost.id,
      'moderated-only-comment',
    );
    await addOwnerActivity(owner.id, deletedPost.id, 'deleted-only-comment');
    await database.db.insert(socialWorkoutComments).values({
      postId: ownerPost.id,
      userId: other.id,
      body: 'other-authored-only-comment',
      idempotencyKey: `comment-${randomUUID()}`,
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    expect(records.outgoingFollows).toHaveLength(1);
    expect(records.outgoingFollowRequests).toHaveLength(1);
    expect(records.outgoingBlocks).toHaveLength(1);
    expect(records.authoredReactions).toHaveLength(3);
    expect(records.authoredComments.map((row) => row.body)).toEqual([
      'self comment',
      'public comment',
      'followed-visible-private-comment',
    ]);

    const serialized = JSON.stringify(projectDataAccessExportSocial(records));
    for (const forbidden of [
      owner.id,
      publicTarget.id,
      followedPrivate.id,
      privateTarget.id,
      blockedTarget.id,
      moderatedTarget.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      ownerPost.id,
      publicPost.id,
      ownerPost.idempotencyKey,
      'private_target',
      'blocked_target',
      'moderated_target',
      'other_complete',
      'https://private.example/owner_complete.png',
      'other-authored-only-comment',
      'unfollowed-private-only-comment',
      'blocked-only-comment',
      'moderated-only-comment',
      'deleted-only-comment',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('returns null for missing and deleted owners', async () => {
    if (!database) throw new Error('Test database was not initialized');
    expect(await repository().loadForUser(randomUUID())).toBeNull();

    const deleted = await insertUser('deleted-social-complete');
    await database.db
      .update(users)
      .set({ deletedAt: new Date('2026-08-08T02:00:00.000Z') })
      .where(eq(users.id, deleted.id));
    expect(await repository().loadForUser(deleted.id)).toBeNull();
  });

  it('fails closed above the outgoing-follow bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser('follow-bound-owner');
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       select
         ('91000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         'follow-bound-' || g || '@example.com',
         'hash',
         'Follow bound ' || g
       from generate_series(1, $1::integer) as g;`,
      [DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS + 1],
    );
    await pool.query(
      `insert into social_follows (follower_user_id, followed_user_id, created_at)
       select
         $1::uuid,
         ('91000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [owner.id, DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS + 1],
    );

    await expect(repository().loadForUser(owner.id)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxOutgoingFollows: DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS },
    });
  });

  it('fails closed above the eligible authored-comment bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser('comment-bound-owner');
    const target = await insertUser('comment-bound-target');
    await insertProfile(target.id, 'comment_bound_target', 'public');
    const post = await insertPost(target.id, 'Comment bound target');
    await pool.query(
      `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key, created_at)
       select
         $1::uuid,
         $2::uuid,
         'bounded comment ' || g,
         'comment-bound-' || g,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $3::integer) as g;`,
      [post.id, owner.id, DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS + 1],
    );

    await expect(repository().loadForUser(owner.id)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxAuthoredComments: DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS },
    });
  });

  it('fails closed above the eligible authored-reaction bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser('reaction-bound-owner');
    const target = await insertUser('reaction-bound-target');
    await insertProfile(target.id, 'reaction_bound_target', 'public');
    await pool.query(
      `insert into social_workout_posts
         (id, user_id, source_workout_revision, snapshot_version, snapshot,
          idempotency_key, created_at)
       select
         ('92000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         1,
         1,
         '{"schemaVersion":1}'::jsonb,
         'reaction-post-' || g,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [target.id, DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS + 1],
    );
    await pool.query(
      `insert into social_workout_reactions (post_id, user_id, created_at)
       select
         ('92000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [owner.id, DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS + 1],
    );

    await expect(repository().loadForUser(owner.id)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: {
        maxAuthoredReactions: DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
      },
    });
  });
});
