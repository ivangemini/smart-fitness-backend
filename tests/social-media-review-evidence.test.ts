import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DeterministicMemoryObjectStorageProvider } from '../src/modules/object-storage/index.js';
import {
  createSocialMediaReviewEvidenceService,
  createSocialMediaReviewService,
} from '../src/services/social-media-review/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'review-evidence-access-secret-0000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'review-evidence-refresh-secret-000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('Social media review evidence export', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    `smart_fitness_review_evidence_${randomUUID().replaceAll('-', '')}`,
  );
  let storage: DeterministicMemoryObjectStorageProvider;

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => {
    await fixture.reset();
    storage = new DeterministicMemoryObjectStorageProvider();
  });
  afterAll(async () => fixture.close());

  const createReviewAsset = async (options?: {
    body?: Buffer;
    storeObject?: boolean;
  }): Promise<{
    assetId: string;
    userId: string;
    objectKey: string;
    body: Buffer;
    stateVersion: number;
  }> => {
    const owner = await fixture.register('review_evidence_owner');
    const assetId = randomUUID();
    const stateVersion = 7;
    const body = options?.body ?? Buffer.from('bounded-review-evidence');
    const sha256 = createHash('sha256').update(body).digest('hex');
    const objectKey = `private/moderation/v1/${owner.user.id}/${assetId}/${sha256}.jpg`;
    const now = new Date('2026-08-02T08:00:00.000Z');
    if (options?.storeObject !== false) {
      await storage.putPrivateObject({
        objectKey,
        contentType: 'image/jpeg',
        body,
        createdAt: now,
      });
    }
    await fixture.pool.query(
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
        $1, $2, 'avatar', 'review_required', $3, $4,
        $5, 'moderation_review_required', 1,
        $6, 'image/jpeg', $7, 1, 1,
        1, $8,
        1, 'social-image-v1', 1, 1,
        '[]'::jsonb, '["gym_training"]'::jsonb, '[]'::jsonb,
        '[]'::jsonb, 'review_required',
        '["possible_minor_uncertain"]'::jsonb, 1,
        25, $9, $9,
        $9, $9, $9, $9,
        $9
       );`,
      [
        assetId,
        owner.user.id,
        stateVersion,
        `review-evidence-${assetId}`,
        'a'.repeat(64),
        objectKey,
        body.length,
        sha256,
        now,
      ],
    );
    return {
      assetId,
      userId: owner.user.id,
      objectKey,
      body,
      stateVersion,
    };
  };

  it('returns verified normalized bytes and appends a privacy-safe audit row', async () => {
    const asset = await createReviewAsset();
    const service = createSocialMediaReviewEvidenceService(fixture.db, storage);

    const result = await service.export({
      assetId: asset.assetId,
      expectedStateVersion: asset.stateVersion,
      operatorId: 'reviewer.evidence',
    });

    expect(result).toMatchObject({
      schemaVersion: 1,
      assetId: asset.assetId,
      stateVersion: 7,
      contentType: 'image/jpeg',
      contentLength: asset.body.length,
    });
    expect(result.body.equals(asset.body)).toBe(true);
    expect(JSON.stringify({ ...result, body: undefined })).not.toContain(
      asset.objectKey,
    );

    const audit = await fixture.pool.query<{
      operator_id: string;
      state_version: number;
      sha256: string;
      content_length: number;
    }>(
      `select operator_id, state_version, sha256, content_length
       from social_media_review_evidence_exports where asset_id = $1;`,
      [asset.assetId],
    );
    expect(audit.rows).toEqual([
      {
        operator_id: 'reviewer.evidence',
        state_version: 7,
        sha256: createHash('sha256').update(asset.body).digest('hex'),
        content_length: asset.body.length,
      },
    ]);
  });

  it('fails closed for missing or mismatched evidence', async () => {
    const missing = await createReviewAsset({ storeObject: false });
    const missingService = createSocialMediaReviewEvidenceService(
      fixture.db,
      storage,
    );
    await expect(
      missingService.export({
        assetId: missing.assetId,
        expectedStateVersion: missing.stateVersion,
        operatorId: 'reviewer.evidence',
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_REVIEW_EVIDENCE_MISSING',
    });

    const mismatched = await createReviewAsset();
    await fixture.pool.query(
      `update social_media_assets set normalized_sha256 = $1 where id = $2;`,
      ['f'.repeat(64), mismatched.assetId],
    );
    const mismatchService = createSocialMediaReviewEvidenceService(
      fixture.db,
      storage,
    );
    await expect(
      mismatchService.export({
        assetId: mismatched.assetId,
        expectedStateVersion: mismatched.stateVersion,
        operatorId: 'reviewer.evidence',
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_REVIEW_EVIDENCE_INTEGRITY_FAILED',
    });
  });

  it('rejects a decision race after the private read and records no export', async () => {
    const asset = await createReviewAsset();
    const review = createSocialMediaReviewService(fixture.db);
    const racingReader = {
      getPrivateObject: async (objectKey: string, maxBytes: number) => {
        const stored = await storage.getPrivateObject(objectKey, maxBytes);
        await review.decide({
          assetId: asset.assetId,
          expectedStateVersion: asset.stateVersion,
          action: 'reject',
          operatorId: 'reviewer.decision',
          reasonCode: 'policy_violation_confirmed',
        });
        return stored;
      },
    };
    const service = createSocialMediaReviewEvidenceService(
      fixture.db,
      racingReader,
    );

    await expect(
      service.export({
        assetId: asset.assetId,
        expectedStateVersion: asset.stateVersion,
        operatorId: 'reviewer.evidence',
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_REVIEW_EVIDENCE_CONFLICT',
    });
    const count = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_media_review_evidence_exports where asset_id = $1;`,
      [asset.assetId],
    );
    expect(count.rows[0]?.count).toBe('0');
  });

  it('keeps audit rows immutable and cascades them with account deletion', async () => {
    const asset = await createReviewAsset();
    const service = createSocialMediaReviewEvidenceService(fixture.db, storage);
    await service.export({
      assetId: asset.assetId,
      expectedStateVersion: asset.stateVersion,
      operatorId: 'reviewer.evidence',
    });

    await expect(
      fixture.pool.query(
        `update social_media_review_evidence_exports
         set operator_id = 'reviewer.changed' where asset_id = $1;`,
        [asset.assetId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      fixture.pool.query(
        'delete from social_media_review_evidence_exports where asset_id = $1;',
        [asset.assetId],
      ),
    ).rejects.toMatchObject({ code: '55000' });

    await fixture.pool.query('delete from users where id = $1;', [
      asset.userId,
    ]);
    const count = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count
       from social_media_review_evidence_exports where asset_id = $1;`,
      [asset.assetId],
    );
    expect(count.rows[0]?.count).toBe('0');
  });
});
