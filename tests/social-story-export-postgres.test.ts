import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-complete-projection.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS,
} from '../src/repositories/data-access-export-social-complete-records.js';
import { DataAccessExportSocialCompleteRepository } from '../src/repositories/data-access-export-social-complete-repository.js';
import { socialMediaAssets } from '../src/schema/social-media-assets.js';
import {
  socialStories,
  socialStoryViews,
  type SocialStoryOverlayPlacement,
} from '../src/schema/social-stories.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_story_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('Story data-access export PostgreSQL source', () => {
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
    await database.db.insert(users).values({
      id,
      email: `${label}-${randomUUID()}@example.com`,
      passwordHash: `password-${randomUUID()}`,
      displayName: label,
    });
    return id;
  };

  const insertStory = async (input: {
    userId: string;
    createdAt: Date;
    deletedAt?: Date | null;
    overlay?: {
      text: string;
      placement: SocialStoryOverlayPlacement;
    } | null;
  }) => {
    if (!database) throw new Error('Test database was not initialized');
    const assetId = randomUUID();
    const storyId = randomUUID();
    const idempotencyKey = `story-export-${randomUUID()}`;
    await database.db.insert(socialMediaAssets).values({
      id: assetId,
      userId: input.userId,
      assetType: 'story_image',
      state: 'upload_pending',
      idempotencyKey: `media-export-${randomUUID()}`,
      requestHash: 'a'.repeat(64),
    });
    await database.db.insert(socialStories).values({
      id: storyId,
      userId: input.userId,
      mediaAssetId: assetId,
      idempotencyKey,
      overlayText: input.overlay?.text ?? null,
      overlayPlacement: input.overlay?.placement ?? null,
      createdAt: input.createdAt,
      expiresAt: new Date(input.createdAt.getTime() + 24 * 60 * 60 * 1000),
      deletedAt: input.deletedAt ?? null,
    });
    return { storyId, assetId, idempotencyKey };
  };

  it('exports only owner-safe Story content, lifecycle and viewing timestamps', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const ownerId = await insertUser('story-export-owner');
    const otherId = await insertUser('story-export-other');
    const activeCreatedAt = new Date('2026-08-08T01:00:00.000Z');
    const deletedCreatedAt = new Date('2026-08-08T02:00:00.000Z');
    const otherCreatedAt = new Date('2026-08-08T03:00:00.000Z');
    const viewedAt = new Date('2026-08-08T04:00:00.000Z');

    const activeOwnerStory = await insertStory({
      userId: ownerId,
      createdAt: activeCreatedAt,
      overlay: { text: 'New PR', placement: 'center' },
    });
    const deletedOwnerStory = await insertStory({
      userId: ownerId,
      createdAt: deletedCreatedAt,
      deletedAt: new Date('2026-08-08T02:30:00.000Z'),
    });
    const otherStory = await insertStory({
      userId: otherId,
      createdAt: otherCreatedAt,
      overlay: { text: 'Other private content', placement: 'bottom' },
    });

    await database.db.insert(socialStoryViews).values([
      {
        storyId: otherStory.storyId,
        viewerUserId: ownerId,
        viewedAt,
      },
      {
        storyId: activeOwnerStory.storyId,
        viewerUserId: otherId,
        viewedAt: new Date('2026-08-08T05:00:00.000Z'),
      },
    ]);

    const records = await repository().loadForUser(ownerId);
    expect(records).not.toBeNull();
    if (!records) return;
    expect(records.authoredStories).toEqual([
      {
        caption: null,
        overlay: { text: 'New PR', placement: 'center' },
        audience: 'following',
        createdAt: activeCreatedAt,
        expiresAt: new Date('2026-08-09T01:00:00.000Z'),
        archivedAt: null,
      },
    ]);
    expect(records.storyViews).toEqual([{ viewedAt }]);

    const serialized = JSON.stringify(projectDataAccessExportSocial(records));
    expect(serialized).toContain('New PR');
    expect(serialized).toContain(activeCreatedAt.toISOString());
    expect(serialized).toContain(viewedAt.toISOString());
    for (const forbidden of [
      ownerId,
      otherId,
      activeOwnerStory.storyId,
      activeOwnerStory.assetId,
      activeOwnerStory.idempotencyKey,
      deletedOwnerStory.storyId,
      deletedOwnerStory.assetId,
      deletedOwnerStory.idempotencyKey,
      otherStory.storyId,
      otherStory.assetId,
      otherStory.idempotencyKey,
      'Other private content',
      deletedCreatedAt.toISOString(),
      otherCreatedAt.toISOString(),
      '2026-08-08T05:00:00.000Z',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('fails closed above the authored Story bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const ownerId = await insertUser('story-export-bound-owner');
    await pool.query(
      `insert into social_media_assets
         (id, user_id, asset_type, state, idempotency_key, request_hash)
       select
         ('93000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'story_image',
         'upload_pending',
         'story-media-bound-' || g,
         repeat('a', 64)
       from generate_series(1, $2::integer) as g;`,
      [ownerId, DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES + 1],
    );
    await pool.query(
      `insert into social_stories
         (id, user_id, media_asset_id, idempotency_key, created_at, expires_at)
       select
         ('94000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         ('93000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         'story-export-bound-' || g,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second',
         timestamptz '2026-08-02 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [ownerId, DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES + 1],
    );

    await expect(repository().loadForUser(ownerId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxAuthoredStories: DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES },
    });
  });

  it('fails closed above the Story-view bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const ownerId = await insertUser('story-view-bound-owner');
    const targetId = await insertUser('story-view-bound-target');
    await pool.query(
      `insert into social_media_assets
         (id, user_id, asset_type, state, idempotency_key, request_hash)
       select
         ('95000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'story_image',
         'upload_pending',
         'story-view-media-bound-' || g,
         repeat('b', 64)
       from generate_series(1, $2::integer) as g;`,
      [targetId, DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS + 1],
    );
    await pool.query(
      `insert into social_stories
         (id, user_id, media_asset_id, idempotency_key, created_at, expires_at)
       select
         ('96000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         ('95000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         'story-view-export-bound-' || g,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second',
         timestamptz '2026-08-02 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [targetId, DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS + 1],
    );
    await pool.query(
      `insert into social_story_views (story_id, viewer_user_id, viewed_at)
       select
         ('96000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         timestamptz '2026-08-01 01:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [ownerId, DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS + 1],
    );

    await expect(repository().loadForUser(ownerId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxStoryViews: DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS },
    });
  });
});
