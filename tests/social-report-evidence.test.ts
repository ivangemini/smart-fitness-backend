import { execSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'report-evidence-access-secret-000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'report-evidence-refresh-secret-00000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_report_evidence_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: testDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

type UserSession = {
  user: { id: string; email: string };
  accessToken: string;
};

type EvidenceRow = {
  target_type: string;
  snapshot_version: number;
  target_snapshot: Record<string, unknown>;
};

runTests('social report evidence', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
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
    apps.push(createApp({ config: testConfig }));
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      `truncate social_reports, social_write_rate_limits, social_notifications,
       social_workout_comments, social_workout_reactions,
       social_workout_posts, social_blocks, social_follow_requests,
       social_follows, social_profiles, sessions, devices, users
       restart identity cascade;`,
    );
  });

  afterAll(async () => {
    while (apps.length) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  const bindManagedAvatar = async (session: UserSession): Promise<string> => {
    const assetId = randomUUID();
    const variant = (name: string, size: number) => {
      const contentHash = createHash('sha256')
        .update(`${session.user.id}:${assetId}:${name}`)
        .digest('hex');
      return {
        width: size,
        height: size,
        mimeType: 'image/jpeg',
        contentHash,
        url: `https://media.test.invalid/public/social-media/v1/${session.user.id}/${assetId}/${name}/${contentHash}.jpg`,
      };
    };
    const descriptor = {
      schemaVersion: 1,
      assetId,
      assetType: 'avatar',
      width: 512,
      height: 512,
      aspectRatio: 1,
      placeholder: { type: 'average_color', value: '#123456' },
      variants: {
        avatar_64: variant('avatar_64', 64),
        avatar_128: variant('avatar_128', 128),
        avatar_256: variant('avatar_256', 256),
        avatar_512: variant('avatar_512', 512),
      },
    };
    const masterHash = createHash('sha256')
      .update(`master:${assetId}`)
      .digest('hex');
    await pool!.query(
      `insert into social_media_assets
       (id, user_id, asset_type, state, state_version, idempotency_key,
        request_hash, normalization_version, normalized_master_object_key,
        normalized_media_type, normalized_byte_size, normalized_width,
        normalized_height, normalized_pixel_count, normalized_sha256,
        normalized_at, media_moderation_schema_version,
        media_moderation_policy_version, media_classifier_parser_version,
        media_ocr_parser_version, media_moderation_decision,
        media_moderation_attempts, media_moderation_latency_ms, moderated_at,
        delivery_version, delivery_started_at, delivery_generated_at,
        public_descriptor, approved_at)
       values ($1, $2, 'avatar', 'approved', 6, $3, $4, 1, $5,
        'image/jpeg', 1024, 512, 512, 262144, $6,
        now() - interval '3 minutes', 1, 'social-image-v1', 1, 1,
        'allow', 1, 10, now() - interval '2 minutes', 1,
        now() - interval '90 seconds', now() - interval '60 seconds',
        $7::jsonb, now());`,
      [
        assetId,
        session.user.id,
        `report-evidence-avatar-${randomUUID()}`,
        createHash('sha256').update(assetId).digest('hex'),
        `private/moderation/v1/${session.user.id}/${assetId}/${masterHash}.jpg`,
        masterHash,
        JSON.stringify(descriptor),
      ],
    );
    const binding = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile/avatar',
      headers: auth(session.accessToken),
      payload: {
        schemaVersion: 1,
        assetId,
        expectedStateVersion: 6,
      },
    });
    expect(binding.statusCode).toBe(200);
    return descriptor.variants.avatar_256.url;
  };

  const createUser = async (
    username: string,
    options: {
      displayName?: string;
      bio?: string;
      managedAvatar?: boolean;
    } = {},
  ): Promise<UserSession> => {
    const register = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${username}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: options.displayName ?? username,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(register.statusCode).toBe(200);
    const session = register.json() as UserSession;
    const profile = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(session.accessToken),
      payload: {
        username,
        displayName: options.displayName ?? username,
        bio: options.bio ?? null,
        visibility: 'public',
      },
    });
    expect(profile.statusCode).toBe(200);
    if (options.managedAvatar) await bindManagedAvatar(session);
    return session;
  };

  const createPost = async (userId: string): Promise<string> => {
    const sessionId = randomUUID();
    await pool!.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status, revision)
       values ($1, $2, now() - interval '45 minutes', now(), 45, 'completed', 1);`,
      [sessionId, userId],
    );
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_posts
       (user_id, source_workout_session_id, source_workout_revision,
        snapshot_version, snapshot, caption, idempotency_key)
       values ($1, $2, 1, 1,
        '{"schemaVersion":1,"title":"Evidence workout","durationMinutes":45,"totalVolume":1250}'::jsonb,
        'Evidence caption', $3)
       returning id;`,
      [userId, sessionId, `evidence-post-${randomUUID()}`],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Post was not created');
    return id;
  };

  const createComment = async (
    postId: string,
    userId: string,
  ): Promise<string> => {
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_workout_comments
       (post_id, user_id, body, idempotency_key)
       values ($1, $2, 'Evidence comment', $3)
       returning id;`,
      [postId, userId, `evidence-comment-${randomUUID()}`],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Comment was not created');
    return id;
  };

  const report = (token: string, url: string, reason = 'spam') =>
    app().inject({
      method: 'POST',
      url,
      headers: auth(token),
      payload: { reason },
    });

  it('captures exact bounded public evidence without private identifiers', async () => {
    const reporter = await createUser('evidence_reporter');
    const author = await createUser('evidence_author', {
      displayName: 'Evidence Author',
      bio: 'Public bio',
      managedAvatar: true,
    });
    const commenter = await createUser('evidence_commenter', {
      displayName: 'Evidence Commenter',
    });
    const postId = await createPost(author.user.id);
    const commentId = await createComment(postId, commenter.user.id);

    for (const url of [
      '/v1/social/reports/profiles/evidence_author',
      `/v1/social/reports/workout-posts/${postId}`,
      `/v1/social/reports/workout-posts/${postId}/comments/${commentId}`,
    ]) {
      const response = await report(reporter.accessToken, url);
      expect(response.statusCode).toBe(200);
    }

    const { rows } = await pool!.query<EvidenceRow>(
      `select target_type, snapshot_version, target_snapshot
       from social_reports
       where reporter_user_id = $1
       order by target_type;`,
      [reporter.user.id],
    );
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.snapshot_version === 1)).toBe(true);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target_type: 'profile',
          target_snapshot: {
            schemaVersion: 1,
            targetType: 'profile',
            profile: {
              username: 'evidence_author',
              displayName: 'Evidence Author',
              bio: 'Public bio',
              avatarUrl: expect.stringMatching(
                /^https:\/\/media\.test\.invalid\/public\/social-media\/v1\//,
              ),
              visibility: 'public',
              createdAt: expect.any(String),
              updatedAt: expect.any(String),
            },
          },
        }),
        expect.objectContaining({
          target_type: 'workout_post',
          target_snapshot: {
            schemaVersion: 1,
            targetType: 'workout_post',
            post: {
              author: {
                username: 'evidence_author',
                displayName: 'Evidence Author',
              },
              caption: 'Evidence caption',
              workout: {
                schemaVersion: 1,
                title: 'Evidence workout',
                durationMinutes: 45,
                totalVolume: 1250,
              },
              createdAt: expect.any(String),
            },
          },
        }),
        expect.objectContaining({
          target_type: 'workout_comment',
          target_snapshot: {
            schemaVersion: 1,
            targetType: 'workout_comment',
            comment: {
              author: {
                username: 'evidence_commenter',
                displayName: 'Evidence Commenter',
              },
              body: 'Evidence comment',
              createdAt: expect.any(String),
            },
            post: {
              author: {
                username: 'evidence_author',
                displayName: 'Evidence Author',
              },
              createdAt: expect.any(String),
            },
          },
        }),
      ]),
    );

    const serialized = JSON.stringify(rows);
    for (const privateValue of [
      reporter.user.id,
      reporter.user.email,
      author.user.id,
      author.user.email,
      commenter.user.id,
      commenter.user.email,
      postId,
      commentId,
    ]) {
      expect(serialized).not.toContain(privateValue);
    }
  });

  it('retains the first evidence snapshot after content changes and deletion', async () => {
    const reporter = await createUser('retention_evidence_reporter');
    const author = await createUser('retention_evidence_author');
    const postId = await createPost(author.user.id);

    const first = await report(
      reporter.accessToken,
      `/v1/social/reports/workout-posts/${postId}`,
    );
    expect(first.statusCode).toBe(200);
    const before = await pool!.query<{ target_snapshot: unknown }>(
      `select target_snapshot from social_reports
       where reporter_user_id = $1 and post_id = $2;`,
      [reporter.user.id, postId],
    );

    await pool!.query(
      `update social_workout_posts
       set caption = 'Changed after first report'
       where id = $1;`,
      [postId],
    );
    const duplicate = await report(
      reporter.accessToken,
      `/v1/social/reports/workout-posts/${postId}`,
      'other',
    );
    expect(duplicate.statusCode).toBe(200);
    await pool!.query('delete from social_workout_posts where id = $1;', [
      postId,
    ]);

    const after = await pool!.query<{ target_snapshot: unknown }>(
      `select target_snapshot from social_reports
       where reporter_user_id = $1 and post_id = $2;`,
      [reporter.user.id, postId],
    );
    expect(after.rows).toEqual(before.rows);
    expect(after.rows[0]?.target_snapshot).toMatchObject({
      post: { caption: 'Evidence caption' },
    });
  });

  it('defaults migrated legacy rows to unavailable evidence', async () => {
    const reporter = await createUser('legacy_evidence_reporter');
    const target = await createUser('legacy_evidence_target');

    const { rows } = await pool!.query<EvidenceRow>(
      `insert into social_reports
       (reporter_user_id, target_type, target_user_id, reason, dedupe_key)
       values ($1, 'profile', $2, 'spam', 'legacy-evidence')
       returning target_type, snapshot_version, target_snapshot;`,
      [reporter.user.id, target.user.id],
    );
    expect(rows[0]).toEqual({
      target_type: 'profile',
      snapshot_version: 1,
      target_snapshot: { schemaVersion: 1, targetType: 'unavailable' },
    });
  });

  it('enforces evidence version, type, shape, and size constraints', async () => {
    const reporter = await createUser('constraint_evidence_reporter');
    const target = await createUser('constraint_evidence_target');
    const insert = (snapshotVersion: number, snapshot: unknown, key: string) =>
      pool!.query(
        `insert into social_reports
         (reporter_user_id, target_type, target_user_id, reason, dedupe_key,
          snapshot_version, target_snapshot)
         values ($1, 'profile', $2, 'spam', $3, $4, $5::jsonb);`,
        [
          reporter.user.id,
          target.user.id,
          key,
          snapshotVersion,
          JSON.stringify(snapshot),
        ],
      );

    await expect(
      insert(2, { schemaVersion: 1, targetType: 'profile' }, 'bad-version'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insert(
        1,
        { schemaVersion: 2, targetType: 'profile' },
        'bad-json-version',
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insert(1, { schemaVersion: 1, targetType: 'workout_post' }, 'bad-type'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insert(1, ['not-an-object'], 'bad-shape'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insert(
        1,
        {
          schemaVersion: 1,
          targetType: 'profile',
          padding: 'x'.repeat(262_144),
        },
        'too-large',
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
