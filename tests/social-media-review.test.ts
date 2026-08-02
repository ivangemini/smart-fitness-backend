import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { SocialMediaCleanupRepository } from '../src/repositories/social-media-cleanup-repository.js';
import { SocialMediaDeliveryRepository } from '../src/repositories/social-media-delivery-repository.js';
import {
  createSocialMediaReviewService,
  SocialMediaReviewServiceError,
} from '../src/services/social-media-review/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_media_review_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

type ReviewActionRow = {
  operator_id: string;
  action: string;
  reason_code: string;
  from_state: string;
  to_state: string;
  from_state_version: number;
  to_state_version: number;
};

runTests('Social media review operations', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;
  const pool = database?.pool ?? null;
  const service = database ? createSocialMediaReviewService(database.db) : null;
  const deliveryRepository = database
    ? new SocialMediaDeliveryRepository(database.db)
    : null;
  const cleanupRepository = database
    ? new SocialMediaCleanupRepository(database.db)
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);
    await pool.query(
      'drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;',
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
    await pool?.end();
    await adminPool?.end();
  });

  const createReviewAsset = async (input?: {
    stateVersion?: number;
    assetType?: 'avatar' | 'workout_post_image';
  }): Promise<{ assetId: string; userId: string; objectKey: string }> => {
    const userId = randomUUID();
    const assetId = randomUUID();
    const stateVersion = input?.stateVersion ?? 7;
    const objectKey = `private/moderation/v1/${userId}/${assetId}.jpg`;
    const now = new Date('2026-08-02T08:00:00.000Z');
    await pool!.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'x', 'Media Owner');`,
      [userId, `${userId}@example.com`],
    );
    await pool!.query(
      `insert into social_media_assets (
        id, user_id, asset_type, state, state_version, idempotency_key,
        request_hash, state_reason_code, normalization_version,
        normalized_master_object_key, normalized_media_type,
        normalized_byte_size, normalized_width, normalized_height,
        normalized_pixel_count, normalized_sha256,
        media_moderation_schema_version, media_moderation_policy_version,
        media_classifier_parser_version, media_ocr_parser_version,
        media_classifier_signals, media_fitness_contexts, media_risk_contexts,
        ocr_moderation_reason_codes, media_moderation_decision,
        media_moderation_reason_codes, media_moderation_attempts,
        media_moderation_latency_ms, created_at, updated_at,
        last_transition_at, quarantined_at, normalized_at, moderated_at,
        review_required_at
       ) values (
        $1, $2, $3, 'review_required', $4, $5,
        $6, 'moderation_review_required', 1,
        $7, 'image/jpeg', 1024, 512, 512,
        262144, $8,
        1, 'social-image-v1',
        1, 1,
        $9::jsonb, $10::jsonb, $11::jsonb,
        '[]'::jsonb, 'review_required',
        $12::jsonb, 1,
        25, $13, $13,
        $13, $13, $13, $13,
        $13
       );`,
      [
        assetId,
        userId,
        input?.assetType ?? 'avatar',
        stateVersion,
        `media-review-${assetId}`,
        'a'.repeat(64),
        objectKey,
        'b'.repeat(64),
        JSON.stringify([
          { category: 'sexual_content', score: 0.35, threshold: 0.4 },
        ]),
        JSON.stringify(['gym_training']),
        JSON.stringify(['possible_minor']),
        JSON.stringify(['possible_minor_uncertain']),
        now,
      ],
    );
    return { assetId, userId, objectKey };
  };

  it('lists a bounded privacy-safe review queue', async () => {
    const asset = await createReviewAsset();

    const items = await service!.list(10);

    expect(items).toEqual([
      expect.objectContaining({
        schemaVersion: 1,
        assetId: asset.assetId,
        assetType: 'avatar',
        stateVersion: 7,
        normalizedWidth: 512,
        normalizedHeight: 512,
        reviewRequiredAt: '2026-08-02T08:00:00.000Z',
      }),
    ]);
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain(asset.userId);
    expect(serialized).not.toContain(asset.objectKey);
    expect(serialized).not.toContain('normalizedMasterObjectKey');
  });

  it('approves by CAS, preserves automated evidence, and enables delivery', async () => {
    const asset = await createReviewAsset();

    await expect(
      service!.decide({
        assetId: asset.assetId,
        expectedStateVersion: 7,
        action: 'approve',
        operatorId: 'media.reviewer',
        reasonCode: 'fitness_context_allowed',
      }),
    ).resolves.toMatchObject({ assetId: asset.assetId, stateVersion: 8 });

    const { rows } = await pool!.query<{
      state: string;
      state_version: number;
      media_moderation_decision: string;
      manual_review_decision: string;
      public_descriptor: unknown;
    }>(
      `select state, state_version, media_moderation_decision,
              manual_review_decision, public_descriptor
       from social_media_assets where id = $1;`,
      [asset.assetId],
    );
    expect(rows[0]).toEqual({
      state: 'quarantined',
      state_version: 8,
      media_moderation_decision: 'review_required',
      manual_review_decision: 'allow',
      public_descriptor: null,
    });
    const delivery = await deliveryRepository!.listReady(10);
    expect(delivery.map((row) => row.id)).toContain(asset.assetId);
  });

  it('rejects by CAS, remains non-public, and records retention eligibility', async () => {
    const asset = await createReviewAsset({ assetType: 'workout_post_image' });

    await service!.decide({
      assetId: asset.assetId,
      expectedStateVersion: 7,
      action: 'reject',
      operatorId: 'media.reviewer',
      reasonCode: 'policy_violation_confirmed',
    });

    const { rows } = await pool!.query<{
      state: string;
      manual_review_decision: string;
      state_reason_code: string;
      retention_until: Date | null;
      public_descriptor: unknown;
    }>(
      `select state, manual_review_decision, state_reason_code,
              retention_until, public_descriptor
       from social_media_assets where id = $1;`,
      [asset.assetId],
    );
    expect(rows[0]).toMatchObject({
      state: 'rejected',
      manual_review_decision: 'reject',
      state_reason_code: 'moderation_rejected',
      public_descriptor: null,
    });
    expect(rows[0]?.retention_until).toBeInstanceOf(Date);
    const retentionUntil = rows[0]?.retention_until;
    expect(retentionUntil).not.toBeNull();
    const beforeExpiry = await cleanupRepository!.listTerminalCleanupCandidates(
      new Date(retentionUntil!.getTime() - 1),
      10,
    );
    expect(beforeExpiry.map((candidate) => candidate.id)).not.toContain(
      asset.assetId,
    );
    const afterExpiry = await cleanupRepository!.listTerminalCleanupCandidates(
      new Date(retentionUntil!.getTime() + 1),
      10,
    );
    expect(afterExpiry.map((candidate) => candidate.id)).toContain(
      asset.assetId,
    );
  });

  it('enforces action-specific reasons and stale state versions', async () => {
    const asset = await createReviewAsset();

    await expect(
      service!.decide({
        assetId: asset.assetId,
        expectedStateVersion: 7,
        action: 'approve',
        operatorId: 'media.reviewer',
        reasonCode: 'policy_violation_confirmed',
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_REVIEW_INVALID_REASON' });
    await expect(
      service!.decide({
        assetId: asset.assetId,
        expectedStateVersion: 6,
        action: 'reject',
        operatorId: 'media.reviewer',
        reasonCode: 'policy_violation_confirmed',
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_REVIEW_CONFLICT' });
    await expect(service!.list(101)).rejects.toBeInstanceOf(
      SocialMediaReviewServiceError,
    );
  });

  it('allows only one concurrent decision and one audit action', async () => {
    const asset = await createReviewAsset();
    const input = {
      assetId: asset.assetId,
      expectedStateVersion: 7,
      action: 'approve' as const,
      operatorId: 'media.concurrent',
      reasonCode: 'no_policy_violation' as const,
    };

    const results = await Promise.allSettled([
      service!.decide(input),
      service!.decide(input),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    const count = await pool!.query<{ count: string }>(
      `select count(*)::text as count from social_media_review_actions
       where asset_id = $1;`,
      [asset.assetId],
    );
    expect(Number(count.rows[0]?.count)).toBe(1);
  });

  it('keeps audit append-only while allowing account cascade cleanup', async () => {
    const asset = await createReviewAsset();
    await service!.decide({
      assetId: asset.assetId,
      expectedStateVersion: 7,
      action: 'reject',
      operatorId: 'media.audit',
      reasonCode: 'possible_minor_safety',
    });

    const { rows } = await pool!.query<ReviewActionRow>(
      `select operator_id, action, reason_code, from_state, to_state,
              from_state_version, to_state_version
       from social_media_review_actions where asset_id = $1;`,
      [asset.assetId],
    );
    expect(rows).toEqual([
      {
        operator_id: 'media.audit',
        action: 'reject',
        reason_code: 'possible_minor_safety',
        from_state: 'review_required',
        to_state: 'rejected',
        from_state_version: 7,
        to_state_version: 8,
      },
    ]);
    await expect(
      pool!.query(
        `update social_media_review_actions set operator_id = 'changed'
         where asset_id = $1;`,
        [asset.assetId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool!.query(
        'delete from social_media_review_actions where asset_id = $1;',
        [asset.assetId],
      ),
    ).rejects.toMatchObject({ code: '55000' });

    await pool!.query('delete from users where id = $1;', [asset.userId]);
    const count = await pool!.query<{ count: string }>(
      `select count(*)::text as count from social_media_review_actions
       where asset_id = $1;`,
      [asset.assetId],
    );
    expect(Number(count.rows[0]?.count)).toBe(0);
  });
});
