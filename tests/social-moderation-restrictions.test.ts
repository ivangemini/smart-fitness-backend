import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { createRepositoryLayer } from '../src/repositories/index.js';
import { createSocialGraphService } from '../src/services/social-graph/index.js';
import { createSocialModerationService } from '../src/services/social-moderation/index.js';
import { createSocialModerationRestrictionService } from '../src/services/social-moderation-restriction/index.js';
import { createSocialNotificationService } from '../src/services/social-notification/index.js';
import { createSocialProfileService } from '../src/services/social-profile/index.js';
import { createSocialReportService } from '../src/services/social-report/index.js';
import { createSocialWorkoutCommentService } from '../src/services/social-workout-comment/index.js';
import { createSocialWorkoutPostService } from '../src/services/social-workout-post/index.js';
import { createSocialWorkoutReactionService } from '../src/services/social-workout-reaction/index.js';
import {
  countSocialModerationRestrictionActions,
  createSocialModerationRestrictionFixture,
} from './support/social-moderation-restriction-fixture.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_restrictions_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('social moderation restrictions', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;
  const pool = database?.pool ?? null;
  const repositories = database ? createRepositoryLayer(database.db) : null;
  const moderation = database
    ? createSocialModerationService(database.db)
    : null;
  const restrictions = database
    ? createSocialModerationRestrictionService(database.db)
    : null;
  const profiles = database ? createSocialProfileService(database.db) : null;
  const graph = database ? createSocialGraphService(database.db) : null;
  const posts = database ? createSocialWorkoutPostService(database.db) : null;
  const comments = database
    ? createSocialWorkoutCommentService(database.db)
    : null;
  const reactions = database
    ? createSocialWorkoutReactionService(database.db)
    : null;
  const notifications = database
    ? createSocialNotificationService(database.db)
    : null;
  const reports = database ? createSocialReportService(database.db) : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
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
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      `truncate social_moderation_restriction_actions,
       social_moderation_restrictions, social_moderation_actions,
       social_reports, social_write_rate_limits, social_notifications,
       social_workout_comments, social_workout_reactions,
       social_workout_posts, social_blocks, social_follow_requests,
       social_follows, social_profiles, workout_sessions, sessions,
       devices, users restart identity cascade;`,
    );
  });

  afterAll(async () => {
    await pool?.end();
    await adminPool?.end();
  });

  const actionCount = (reportId: string) =>
    countSocialModerationRestrictionActions(pool!, reportId);

  const reopenAndRestore = async (reportId: string) => {
    await moderation!.transitionReport({
      reportId,
      toStatus: 'reviewing',
      operatorId: 'moderator.restore',
      reasonCode: 'reopened',
    });
    return restrictions!.apply({
      reportId,
      action: 'restore',
      operatorId: 'moderator.restore',
      reason: 'appeal_accepted',
    });
  };

  it('hides a profile across discovery, content, writes, and notifications', async () => {
    const fixture = await createSocialModerationRestrictionFixture(pool!);
    const input = {
      reportId: fixture.profileReportId,
      action: 'hide' as const,
      operatorId: 'moderator.profile',
      reason: 'policy_violation' as const,
    };

    await expect(restrictions!.apply(input)).resolves.toMatchObject({
      targetType: 'profile',
      active: true,
    });
    await expect(restrictions!.apply(input)).resolves.toMatchObject({
      active: true,
    });
    expect(await actionCount(fixture.profileReportId)).toBe(1);
    expect(
      await repositories!.socialProfiles.getByUserIdIncludingRestricted(
        fixture.targetId,
      ),
    ).not.toBeNull();
    expect(
      await repositories!.socialProfiles.getByUserId(fixture.targetId),
    ).toBeNull();
    await expect(
      profiles!.getProfileByUsername(fixture.viewerId, 'target_fit'),
    ).rejects.toMatchObject({ code: 'SOCIAL_PROFILE_NOT_FOUND' });
    await expect(
      profiles!.upsertOwnProfile(fixture.targetId, {
        username: 'target_fit',
        bio: 'Bypass attempt',
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_PROFILE_NOT_FOUND' });

    expect(
      (await graph!.listFollowing(fixture.viewerId, { limit: 10 })).items,
    ).toEqual([]);
    expect(
      (await posts!.listFollowingFeed(fixture.viewerId, { limit: 10 })).items,
    ).toEqual([]);
    await expect(
      posts!.listByUsername(fixture.viewerId, 'target_fit', { limit: 10 }),
    ).rejects.toMatchObject({ code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' });
    expect(
      (await notifications!.list(fixture.viewerId, { limit: 10 })).items,
    ).toEqual([]);
    expect(
      await reactions!.get(fixture.viewerId, fixture.viewerPostId),
    ).toMatchObject({
      reacted: false,
      reactionCount: 0,
    });

    await expect(
      graph!.follow(fixture.targetId, 'viewer_fit'),
    ).rejects.toMatchObject({
      code: 'SOCIAL_PROFILE_REQUIRED',
    });
    await expect(
      posts!.create(fixture.targetId, {
        sourceWorkoutSessionId: randomUUID(),
        idempotencyKey: randomUUID(),
        share: {
          title: true,
          duration: false,
          exercises: false,
          sets: false,
          load: false,
          repetitions: false,
          rpe: false,
          volume: false,
        },
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_PROFILE_REQUIRED' });
    await expect(
      comments!.create(fixture.targetId, fixture.viewerPostId, {
        body: 'Hidden write',
        idempotencyKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_PROFILE_REQUIRED' });
    await expect(
      reactions!.react(fixture.targetId, fixture.viewerPostId),
    ).rejects.toMatchObject({ code: 'SOCIAL_PROFILE_REQUIRED' });
    await expect(
      reports!.reportProfile(fixture.viewerId, 'target_fit', 'spam'),
    ).rejects.toMatchObject({ code: 'SOCIAL_REPORT_TARGET_NOT_FOUND' });

    await expect(
      reopenAndRestore(fixture.profileReportId),
    ).resolves.toMatchObject({
      active: false,
      restoreReason: 'appeal_accepted',
    });
    expect(await actionCount(fixture.profileReportId)).toBe(2);
    await expect(
      profiles!.getProfileByUsername(fixture.viewerId, 'target_fit'),
    ).resolves.toMatchObject({ username: 'target_fit' });
    expect(
      (await posts!.listFollowingFeed(fixture.viewerId, { limit: 10 })).items,
    ).toHaveLength(1);
    expect(
      (await notifications!.list(fixture.viewerId, { limit: 10 })).items,
    ).toHaveLength(4);
    expect(
      await reactions!.get(fixture.viewerId, fixture.viewerPostId),
    ).toMatchObject({
      reactionCount: 1,
    });
  });

  it('hides and restores one workout post without hiding its author', async () => {
    const fixture = await createSocialModerationRestrictionFixture(pool!);
    const input = {
      reportId: fixture.postReportId,
      action: 'hide' as const,
      operatorId: 'moderator.post',
      reason: 'urgent_safety' as const,
    };

    await restrictions!.apply(input);
    await restrictions!.apply(input);
    expect(await actionCount(fixture.postReportId)).toBe(1);
    await expect(
      profiles!.getProfileByUsername(fixture.viewerId, 'target_fit'),
    ).resolves.toMatchObject({ username: 'target_fit' });
    await expect(
      posts!.get(fixture.viewerId, fixture.targetPostId),
    ).rejects.toMatchObject({ code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' });
    expect(
      (
        await posts!.listByUsername(fixture.viewerId, 'target_fit', {
          limit: 10,
        })
      ).items,
    ).toEqual([]);
    expect(
      (await posts!.listFollowingFeed(fixture.viewerId, { limit: 10 })).items,
    ).toEqual([]);
    await expect(
      comments!.list(fixture.viewerId, fixture.targetPostId, { limit: 10 }),
    ).rejects.toMatchObject({ code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' });
    await expect(
      reactions!.get(fixture.viewerId, fixture.targetPostId),
    ).rejects.toMatchObject({ code: 'SOCIAL_WORKOUT_POST_NOT_FOUND' });
    await expect(
      reports!.reportWorkoutPost(
        fixture.viewerId,
        fixture.targetPostId,
        'spam',
      ),
    ).rejects.toMatchObject({ code: 'SOCIAL_REPORT_TARGET_NOT_FOUND' });
    expect(
      (await notifications!.list(fixture.viewerId, { limit: 10 })).items.some(
        (item) => item.postId === fixture.targetPostId,
      ),
    ).toBe(false);

    await reopenAndRestore(fixture.postReportId);
    expect(await actionCount(fixture.postReportId)).toBe(2);
    await expect(
      posts!.get(fixture.viewerId, fixture.targetPostId),
    ).resolves.toMatchObject({ id: fixture.targetPostId });
    expect(
      (await posts!.listFollowingFeed(fixture.viewerId, { limit: 10 })).items,
    ).toHaveLength(1);
  });

  it('hides and restores one comment while preserving the parent post', async () => {
    const fixture = await createSocialModerationRestrictionFixture(pool!);
    const input = {
      reportId: fixture.commentReportId,
      action: 'hide' as const,
      operatorId: 'moderator.comment',
      reason: 'policy_violation' as const,
    };

    await restrictions!.apply(input);
    await restrictions!.apply(input);
    expect(await actionCount(fixture.commentReportId)).toBe(1);
    await expect(
      posts!.get(fixture.viewerId, fixture.viewerPostId),
    ).resolves.toMatchObject({ id: fixture.viewerPostId });
    expect(
      (
        await comments!.list(fixture.viewerId, fixture.viewerPostId, {
          limit: 10,
        })
      ).items,
    ).toEqual([]);
    expect(
      (await notifications!.list(fixture.viewerId, { limit: 10 })).items.some(
        (item) => item.commentId === fixture.targetCommentId,
      ),
    ).toBe(false);
    await expect(
      reports!.reportWorkoutComment(
        fixture.viewerId,
        fixture.viewerPostId,
        fixture.targetCommentId,
        'spam',
      ),
    ).rejects.toMatchObject({ code: 'SOCIAL_REPORT_TARGET_NOT_FOUND' });

    await reopenAndRestore(fixture.commentReportId);
    expect(await actionCount(fixture.commentReportId)).toBe(2);
    expect(
      (
        await comments!.list(fixture.viewerId, fixture.viewerPostId, {
          limit: 10,
        })
      ).items,
    ).toHaveLength(1);
  });

  it('enforces restriction constraints and append-only audit cleanup', async () => {
    const fixture = await createSocialModerationRestrictionFixture(pool!);
    await restrictions!.apply({
      reportId: fixture.profileReportId,
      action: 'hide',
      operatorId: 'moderator.audit',
      reason: 'other',
    });

    await expect(
      pool!.query(
        `update social_moderation_restriction_actions
         set operator_id = 'moderator.changed'
         where source_report_id = $1;`,
        [fixture.profileReportId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool!.query(
        `delete from social_moderation_restriction_actions
         where source_report_id = $1;`,
        [fixture.profileReportId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool!.query(
        `insert into social_moderation_restrictions
         (target_type, target_user_id, post_id, target_key, hidden_by,
          hidden_reason)
         values ('profile', $1, $2, $3, 'moderator.audit', 'other');`,
        [fixture.targetId, fixture.targetPostId, `invalid:${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool!.query('delete from users where id = $1;', [fixture.targetId]);
    const { rows } = await pool!.query<{
      restrictions: string;
      actions: string;
    }>(
      `select
       (select count(*) from social_moderation_restrictions
        where target_user_id = $1)::text as restrictions,
       (select count(*) from social_moderation_restriction_actions)::text as actions;`,
      [fixture.targetId],
    );
    expect(rows[0]).toEqual({ restrictions: '0', actions: '0' });
  });
});
