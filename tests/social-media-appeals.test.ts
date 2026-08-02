import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { SocialMediaAppealDto } from '../src/modules/social-media/appeal-contracts.js';
import { SocialMediaCleanupRepository } from '../src/repositories/social-media-cleanup-repository.js';
import { createSocialMediaReviewService } from '../src/services/social-media-review/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'media-appeal-access-secret-00000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'media-appeal-refresh-secret-0000000000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;
const DAY_MS = 24 * 60 * 60 * 1000;

type AppealResponse = { appeal: SocialMediaAppealDto | null };

type RejectedAsset = {
  assetId: string;
  stateVersion: number;
  retainedUntil: Date;
};

runTests('Social media owner appeals', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    `smart_fitness_media_appeals_${randomUUID().replaceAll('-', '')}`,
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  const createRejectedAsset = async (
    ownerId: string,
    options?: { manual?: boolean; retainedUntil?: Date; createdAt?: Date },
  ): Promise<RejectedAsset> => {
    const assetId = randomUUID();
    const stateVersion = 5;
    const now = options?.createdAt ?? new Date('2026-08-02T08:00:00.000Z');
    const retainedUntil =
      options?.retainedUntil ?? new Date(now.getTime() + 14 * DAY_MS);
    const manual = options?.manual ?? false;
    const assetTimestamp =
      retainedUntil.getTime() < now.getTime()
        ? new Date(retainedUntil.getTime() - DAY_MS)
        : now;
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
        media_moderation_latency_ms, manual_review_decision,
        manual_reviewed_at, retention_until, created_at, updated_at,
        last_transition_at, quarantined_at, normalized_at, moderated_at,
        review_required_at, rejected_at
       ) values (
        $1, $2, 'avatar', 'rejected', $3, $4,
        $5, 'moderation_rejected', 1,
        $6, 'image/jpeg', 1024, 512, 512,
        262144, $7,
        1, 'social-image-v1', 1, 1,
        $8::jsonb, $9::jsonb, $10::jsonb,
        '[]'::jsonb, $11,
        $12::jsonb, 1, 25, $13,
        $14, $15, $16, $16,
        $16, $16, $16, $16,
        $17, $16
       );`,
      [
        assetId,
        ownerId,
        stateVersion,
        `media-appeal-${assetId}`,
        'a'.repeat(64),
        `private/moderation/v1/${ownerId}/${assetId}.jpg`,
        'b'.repeat(64),
        JSON.stringify([
          { category: 'sexual_content', score: 0.45, threshold: 0.4 },
        ]),
        JSON.stringify(['gym_training']),
        JSON.stringify([]),
        manual ? 'review_required' : 'reject',
        JSON.stringify(['classifier_reject']),
        manual ? 'reject' : null,
        manual ? now : null,
        retainedUntil,
        assetTimestamp,
        manual ? now : null,
      ],
    );
    return { assetId, stateVersion, retainedUntil };
  };

  const submitAppeal = async (
    accessToken: string,
    asset: RejectedAsset,
    input?: { idempotencyKey?: string; statement?: string | null },
  ) =>
    fixture.authApp.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${asset.assetId}/appeal`,
      headers: fixture.auth(accessToken),
      payload: {
        schemaVersion: 1,
        expectedStateVersion: asset.stateVersion,
        idempotencyKey: input?.idempotencyKey ?? `appeal-${randomUUID()}`,
        reasonCode: 'fitness_context_misclassified',
        statement: input?.statement ?? 'This is a normal gym progress photo.',
      },
    });

  it('reopens an eligible rejected asset without making it public', async () => {
    const owner = await fixture.register('appeal_owner');
    const asset = await createRejectedAsset(owner.user.id);

    const response = await submitAppeal(owner.accessToken, asset);

    expect(response.statusCode).toBe(200);
    const created = response.json() as AppealResponse;
    expect(created.appeal).toMatchObject({
      schemaVersion: 1,
      assetId: asset.assetId,
      status: 'pending',
      reasonCode: 'fitness_context_misclassified',
      submittedStateVersion: 5,
      reopenedStateVersion: 6,
    });
    const row = await fixture.pool.query<{
      state: string;
      state_version: number;
      appeal_pending_at: Date;
      retention_until: Date | null;
      public_descriptor: unknown;
      manual_review_decision: string | null;
    }>(
      `select state, state_version, appeal_pending_at, retention_until,
              public_descriptor, manual_review_decision
       from social_media_assets where id = $1;`,
      [asset.assetId],
    );
    expect(row.rows[0]).toMatchObject({
      state: 'review_required',
      state_version: 6,
      retention_until: null,
      public_descriptor: null,
      manual_review_decision: null,
    });
    expect(row.rows[0]?.appeal_pending_at).toBeInstanceOf(Date);

    const get = await fixture.authApp.inject({
      method: 'GET',
      url: `/v1/social/media/assets/${asset.assetId}/appeal`,
      headers: fixture.auth(owner.accessToken),
    });
    expect(get.statusCode).toBe(200);
    expect(get.json()).toEqual(created);
    expect(JSON.stringify(created)).not.toContain(owner.user.id);
    expect(JSON.stringify(created)).not.toContain('objectKey');
  });

  it('replays the same request and rejects key reuse, second appeals, and cross-owner access', async () => {
    const owner = await fixture.register('appeal_idempotent');
    const other = await fixture.register('appeal_other');
    const firstAsset = await createRejectedAsset(owner.user.id);
    const key = `appeal-${randomUUID()}`;

    const first = await submitAppeal(owner.accessToken, firstAsset, {
      idempotencyKey: key,
    });
    const replay = await submitAppeal(owner.accessToken, firstAsset, {
      idempotencyKey: key,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());

    const reused = await fixture.authApp.inject({
      method: 'POST',
      url: `/v1/social/media/assets/${firstAsset.assetId}/appeal`,
      headers: fixture.auth(owner.accessToken),
      payload: {
        schemaVersion: 1,
        expectedStateVersion: firstAsset.stateVersion,
        idempotencyKey: key,
        reasonCode: 'other',
        statement: 'Different request.',
      },
    });
    expect(reused.statusCode).toBe(409);
    expect(reused.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_APPEAL_IDEMPOTENCY_KEY_REUSE' },
    });

    const secondKey = `appeal-${randomUUID()}`;
    const second = await submitAppeal(owner.accessToken, firstAsset, {
      idempotencyKey: secondKey,
    });
    expect(second.statusCode).toBe(409);

    const crossOwner = await fixture.authApp.inject({
      method: 'GET',
      url: `/v1/social/media/assets/${firstAsset.assetId}/appeal`,
      headers: fixture.auth(other.accessToken),
    });
    expect(crossOwner.statusCode).toBe(404);
  });

  it('rejects expired or cleaned evidence and enforces one appeal per asset', async () => {
    const owner = await fixture.register('appeal_expired');
    const expired = await createRejectedAsset(owner.user.id, {
      createdAt: new Date('2026-07-18T08:00:00.000Z'),
      retainedUntil: new Date('2026-08-01T08:00:00.000Z'),
    });
    const expiredResponse = await submitAppeal(owner.accessToken, expired);
    expect(expiredResponse.statusCode).toBe(410);
    expect(expiredResponse.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_APPEAL_EXPIRED' },
    });

    const cleaned = await createRejectedAsset(owner.user.id);
    await fixture.pool.query(
      `update social_media_assets set origin_cleanup_at = updated_at where id = $1;`,
      [cleaned.assetId],
    );
    const cleanedResponse = await submitAppeal(owner.accessToken, cleaned);
    expect(cleanedResponse.statusCode).toBe(409);
    expect(cleanedResponse.json()).toMatchObject({
      error: { code: 'SOCIAL_MEDIA_APPEAL_NOT_ELIGIBLE' },
    });
  });

  it('lets the operator approve an appeal and resolves it atomically', async () => {
    const owner = await fixture.register('appeal_approved');
    const asset = await createRejectedAsset(owner.user.id, { manual: true });
    await submitAppeal(owner.accessToken, asset);
    const review = createSocialMediaReviewService(fixture.db);
    const queue = await review.list(10);
    expect(queue).toEqual([
      expect.objectContaining({
        assetId: asset.assetId,
        stateVersion: 6,
        appeal: expect.objectContaining({
          reasonCode: 'fitness_context_misclassified',
          statement: 'This is a normal gym progress photo.',
        }),
      }),
    ]);

    await review.decide({
      assetId: asset.assetId,
      expectedStateVersion: 6,
      action: 'approve',
      operatorId: 'appeal.reviewer',
      reasonCode: 'fitness_context_allowed',
    });

    const result = await fixture.pool.query<{
      state: string;
      manual_review_decision: string;
      appeal_pending_at: Date | null;
      retention_until: Date | null;
      status: string;
      resolved_at: Date;
    }>(
      `select a.state, a.manual_review_decision, a.appeal_pending_at,
              a.retention_until, p.status, p.resolved_at
       from social_media_assets a join social_media_appeals p on p.asset_id = a.id
       where a.id = $1;`,
      [asset.assetId],
    );
    expect(result.rows[0]).toMatchObject({
      state: 'quarantined',
      manual_review_decision: 'allow',
      appeal_pending_at: null,
      retention_until: null,
      status: 'approved',
    });
    expect(result.rows[0]?.resolved_at).toBeInstanceOf(Date);
  });

  it('retains rejected appeal evidence for fourteen days, then exposes cleanup eligibility', async () => {
    const owner = await fixture.register('appeal_rejected');
    const asset = await createRejectedAsset(owner.user.id);
    await submitAppeal(owner.accessToken, asset);
    const review = createSocialMediaReviewService(fixture.db);
    await review.decide({
      assetId: asset.assetId,
      expectedStateVersion: 6,
      action: 'reject',
      operatorId: 'appeal.reviewer',
      reasonCode: 'policy_violation_confirmed',
    });

    const repository = new SocialMediaCleanupRepository(fixture.db);
    const resolvedAt = new Date();
    const before = await repository.listTerminalCleanupCandidates(
      new Date(resolvedAt.getTime() + 13 * DAY_MS),
      10,
    );
    expect(before.map((row) => row.id)).not.toContain(asset.assetId);
    const after = await repository.listTerminalCleanupCandidates(
      new Date(resolvedAt.getTime() + 15 * DAY_MS),
      10,
    );
    expect(after.map((row) => row.id)).toContain(asset.assetId);
  });

  it('cascades appeals on account deletion', async () => {
    const owner = await fixture.register('appeal_delete');
    const asset = await createRejectedAsset(owner.user.id);
    await submitAppeal(owner.accessToken, asset);

    await fixture.pool.query('delete from users where id = $1;', [
      owner.user.id,
    ]);

    const count = await fixture.pool.query<{ count: string }>(
      `select count(*)::text as count from social_media_appeals
       where asset_id = $1;`,
      [asset.assetId],
    );
    expect(count.rows[0]?.count).toBe('0');
  });
});
