import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';

import { Pool } from 'pg';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

const migrationCommand = 'npm run db:migrate';

runDbTests('database migration integration', () => {
  const pool = new Pool({ connectionString: databaseUrl });

  beforeAll(async () => {
    await pool.query(
      'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;',
    );
    execSync(migrationCommand, {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'inherit',
    });
  }, 120_000);

  afterAll(async () => {
    await pool.end();
  });

  it('creates the expected tables', async () => {
    const { rows } = await pool.query<{ table_name: string }>(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
      order by table_name;
    `);

    expect(rows.map((row) => row.table_name)).toEqual([
      'body_measurements',
      'coach_agent_runs',
      'coach_runs',
      'conflicts',
      'custom_exercises',
      'devices',
      'exercise_catalog',
      'fitness_profiles',
      'food_cache',
      'food_catalog',
      'food_entries',
      'meal_templates',
      'nutrition_library_items',
      'nutrition_targets',
      'password_reset_tokens',
      'recovery_check_ins',
      'sessions',
      'social_blocks',
      'social_follow_requests',
      'social_follows',
      'social_moderation_actions',
      'social_notifications',
      'social_profiles',
      'social_reports',
      'social_workout_comments',
      'social_workout_posts',
      'social_workout_reactions',
      'social_write_rate_limits',
      'sync_operations',
      'training_programs',
      'user_limitations',
      'users',
      'weight_history',
      'workout_session_exercises',
      'workout_sessions',
      'workout_sets',
      'workout_templates',
    ]);
  });

  it('enforces foreign keys and unique constraints', async () => {
    const userId = randomUUID();
    const secondUserId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values
         ($1, 'alice@example.com', 'x', 'Alice'),
         ($2, 'bob@example.com', 'x', 'Bob');`,
      [userId, secondUserId],
    );

    const deviceResult = await pool.query<{ id: string }>(
      `insert into devices (id, user_id, device_name, platform, app_version, last_seen_at)
       values ($1, $2, 'iPhone 15', 'ios', '1.0.0', now()) returning id;`,
      [randomUUID(), userId],
    );
    expect(deviceResult.rows[0]?.id).toBeTruthy();

    await expect(
      pool.query(
        `insert into devices (id, user_id, device_name, platform, app_version, last_seen_at) values ($1, $2, 'iPad', 'ios', '1.0.0', now());`,
        [randomUUID(), '00000000-0000-0000-0000-000000000000'],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      pool.query(
        `insert into users (id, email, password_hash, display_name) values ($1, 'alice@example.com', 'x', 'Alice 2');`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await pool.query(
      `insert into password_reset_tokens (user_id, token_hash, expires_at)
       values ($1, $2, now() + interval '30 minutes');`,
      [userId, 'a'.repeat(64)],
    );
    await expect(
      pool.query(
        `insert into password_reset_tokens (user_id, token_hash, expires_at)
         values ($1, $2, now() + interval '30 minutes');`,
        [userId, 'a'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await pool.query(
      `insert into social_profiles (user_id, username, display_name)
       values ($1, 'alice_fit', 'Alice');`,
      [userId],
    );
    await expect(
      pool.query(
        `insert into social_profiles (user_id, username, display_name)
         values ($1, 'alice_other', 'Alice');`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_profiles (user_id, username, display_name)
         values ($1, 'alice_fit', 'Bob');`,
        [secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_profiles (user_id, username, display_name)
         values ($1, 'Bad-Username', 'Bob');`,
        [secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool.query(
      `insert into social_follows (follower_user_id, followed_user_id)
       values ($1, $2);`,
      [userId, secondUserId],
    );
    await expect(
      pool.query(
        `insert into social_follows (follower_user_id, followed_user_id)
         values ($1, $2);`,
        [userId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_follows (follower_user_id, followed_user_id)
         values ($1, $1);`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_follow_requests (requester_user_id, target_user_id)
         values ($1, $1);`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_blocks (blocker_user_id, blocked_user_id)
         values ($1, $1);`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const workoutSessionId = randomUUID();
    await pool.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status, revision)
       values ($1, $2, now() - interval '30 minutes', now(), 30, 'completed', 1);`,
      [workoutSessionId, userId],
    );
    const socialPostResult = await pool.query<{ id: string }>(
      `insert into social_workout_posts
       (user_id, source_workout_session_id, source_workout_revision,
        snapshot_version, snapshot, idempotency_key)
       values ($1, $2, 1, 1, '{"schemaVersion":1}'::jsonb, 'migration-post-key')
       returning id;`,
      [userId, workoutSessionId],
    );
    const socialPostId = socialPostResult.rows[0]?.id;
    expect(socialPostId).toBeTruthy();
    await expect(
      pool.query(
        `insert into social_workout_posts
         (user_id, source_workout_session_id, source_workout_revision,
          snapshot_version, snapshot, idempotency_key)
         values ($1, $2, 1, 1, '{"schemaVersion":1}'::jsonb, 'migration-post-key');`,
        [userId, workoutSessionId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_workout_posts
         (user_id, source_workout_revision, snapshot_version, snapshot,
          idempotency_key)
         values ($1, 1, 2, '{"schemaVersion":2}'::jsonb, 'bad-version');`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool.query(
      `insert into social_workout_reactions (post_id, user_id)
       values ($1, $2);`,
      [socialPostId, secondUserId],
    );
    await expect(
      pool.query(
        `insert into social_workout_reactions (post_id, user_id)
         values ($1, $2);`,
        [socialPostId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_workout_reactions (post_id, user_id)
         values ($1, $2);`,
        [randomUUID(), secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      pool.query(
        `insert into social_workout_reactions (post_id, user_id)
         values ($1, $2);`,
        [socialPostId, randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    const commentResult = await pool.query<{ id: string }>(
      `insert into social_workout_comments
       (post_id, user_id, body, idempotency_key)
       values ($1, $2, 'Great workout', 'migration-comment-key')
       returning id;`,
      [socialPostId, secondUserId],
    );
    const commentId = commentResult.rows[0]?.id;
    expect(commentId).toBeTruthy();
    await expect(
      pool.query(
        `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key)
         values ($1, $2, 'Replay', 'migration-comment-key');`,
        [socialPostId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key)
         values ($1, $2, '', 'empty-comment');`,
        [socialPostId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key)
         values ($1, $2, $3, 'long-comment');`,
        [socialPostId, secondUserId, 'x'.repeat(501)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key)
         values ($1, $2, 'Missing post', 'missing-post-comment');`,
        [randomUUID(), secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      pool.query(
        `insert into social_workout_comments
         (post_id, user_id, body, idempotency_key)
         values ($1, $2, 'Missing user', 'missing-user-comment');`,
        [socialPostId, randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await pool.query(
      `insert into social_notifications
       (user_id, actor_user_id, type, dedupe_key)
       values ($1, $2, 'follow_request', 'follow-request-key');`,
      [secondUserId, userId],
    );
    await pool.query(
      `insert into social_notifications
       (user_id, actor_user_id, type, post_id, dedupe_key)
       values ($1, $2, 'workout_reaction', $3, 'reaction-key');`,
      [userId, secondUserId, socialPostId],
    );
    await pool.query(
      `insert into social_notifications
       (user_id, actor_user_id, type, post_id, comment_id, dedupe_key)
       values ($1, $2, 'workout_comment', $3, $4, 'comment-key');`,
      [userId, secondUserId, socialPostId, commentId],
    );
    await expect(
      pool.query(
        `insert into social_notifications
         (user_id, actor_user_id, type, dedupe_key)
         values ($1, $2, 'follow_request', 'follow-request-key');`,
        [secondUserId, userId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_notifications
         (user_id, actor_user_id, type, dedupe_key)
         values ($1, $1, 'follow_request', 'self-notification');`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_notifications
         (user_id, actor_user_id, type, dedupe_key)
         values ($1, $2, 'unknown', 'invalid-type');`,
        [userId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_notifications
         (user_id, actor_user_id, type, dedupe_key)
         values ($1, $2, 'workout_reaction', 'missing-target');`,
        [userId, secondUserId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_notifications
         (user_id, actor_user_id, type, post_id, dedupe_key)
         values ($1, $2, 'workout_reaction', $3, 'missing-post');`,
        [userId, secondUserId, randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await pool.query('delete from social_workout_posts where id = $1;', [
      socialPostId,
    ]);
    const reactionCount = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_workout_reactions
       where post_id = $1;`,
      [socialPostId],
    );
    expect(Number(reactionCount.rows[0]?.count)).toBe(0);
    const commentCount = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_workout_comments
       where post_id = $1;`,
      [socialPostId],
    );
    expect(Number(commentCount.rows[0]?.count)).toBe(0);
    const targetedNotificationCount = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_notifications
       where post_id = $1 or comment_id = $2;`,
      [socialPostId, commentId],
    );
    expect(Number(targetedNotificationCount.rows[0]?.count)).toBe(0);
  });

  it('creates indexes for updatedAt, revision, and deviceId', async () => {
    const { rows } = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes where schemaname = 'public' order by indexname;
    `);
    const indexNames = rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'users_updated_at_idx',
        'users_revision_idx',
        'users_device_id_idx',
        'devices_user_id_idx',
        'devices_updated_at_idx',
        'sync_operations_device_id_idx',
        'custom_exercises_revision_idx',
        'meal_templates_revision_idx',
        'nutrition_library_items_revision_idx',
        'nutrition_library_items_user_library_unique',
        'password_reset_tokens_hash_unique',
        'password_reset_tokens_user_created_idx',
        'password_reset_tokens_expires_at_idx',
        'social_profiles_user_unique',
        'social_profiles_username_unique',
        'social_profiles_visibility_idx',
        'social_follows_pair_unique',
        'social_follows_follower_idx',
        'social_follows_followed_idx',
        'social_follow_requests_pair_unique',
        'social_follow_requests_requester_idx',
        'social_follow_requests_target_idx',
        'social_blocks_pair_unique',
        'social_blocks_blocker_idx',
        'social_blocks_blocked_idx',
        'social_workout_posts_user_idempotency_unique',
        'social_workout_posts_user_created_idx',
        'social_workout_posts_source_session_idx',
        'social_workout_reactions_post_user_unique',
        'social_workout_reactions_post_idx',
        'social_workout_reactions_user_idx',
        'social_workout_comments_user_idempotency_unique',
        'social_workout_comments_post_created_idx',
        'social_workout_comments_user_idx',
        'social_notifications_user_dedupe_unique',
        'social_notifications_user_created_idx',
        'social_notifications_user_read_idx',
        'social_notifications_actor_idx',
        'social_write_rate_limits_user_policy_unique',
        'social_write_rate_limits_updated_idx',
        'social_reports_reporter_dedupe_unique',
        'social_reports_target_user_idx',
        'social_reports_post_idx',
        'social_reports_comment_idx',
        'social_reports_status_created_idx',
        'social_moderation_actions_report_created_idx',
        'social_moderation_actions_operator_created_idx',
      ]),
    );
  });

  it('exposes soft delete and revision columns on syncable tables', async () => {
    const { rows } = await pool.query<{ table_name: string; column_name: string }>(`
      select table_name, column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name in (
          'users', 'workout_sessions', 'sync_operations', 'custom_exercises',
          'meal_templates', 'nutrition_library_items'
        )
        and column_name in ('deleted_at', 'revision', 'device_id', 'updated_by')
      order by table_name, column_name;
    `);
    const pairs = rows.map((row) => `${row.table_name}.${row.column_name}`);
    expect(pairs).toEqual(
      expect.arrayContaining([
        'users.deleted_at',
        'users.revision',
        'users.device_id',
        'users.updated_by',
        'workout_sessions.deleted_at',
        'workout_sessions.revision',
        'sync_operations.deleted_at',
        'sync_operations.revision',
        'custom_exercises.deleted_at',
        'custom_exercises.revision',
        'meal_templates.deleted_at',
        'meal_templates.revision',
        'nutrition_library_items.deleted_at',
        'nutrition_library_items.revision',
        'nutrition_library_items.device_id',
        'nutrition_library_items.updated_by',
      ]),
    );
  });
});
