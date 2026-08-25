import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { MediaClassifierProvider } from '../../modules/media-moderation/provider.js';
import {
  createTextModerator,
  safeClassifier,
  safeOcr,
  setup,
} from './social-media-moderation-worker.test-support.js';

describe('SocialMediaModerationWorker', () => {
  it('normalizes privately, allows fitness media, and deduplicates a repeated run', async () => {
    const classifier = safeClassifier();
    const ocr = safeOcr();
    const textModerator = createTextModerator();
    const context = await setup({ classifier, ocr, textModerator });

    const first = await context.worker.processOwnedAsset(
      context.userId,
      context.assetId,
    );
    expect(first).toMatchObject({
      state: 'quarantined',
      stateReasonCode: null,
      mediaModerationDecision: 'allow',
      mediaModerationFailureCode: null,
      publicDescriptor: null,
    });
    expect(first.normalizedMasterObjectKey).toMatch(
      /^private\/moderation\/v1\//u,
    );
    expect(
      context.storage.hasPrivateObject(first.normalizedMasterObjectKey!),
    ).toBe(true);
    expect(first.ocrTextHash).toBe('b'.repeat(64));

    const replay = await context.worker.processOwnedAsset(
      context.userId,
      context.assetId,
    );
    expect(replay.stateVersion).toBe(first.stateVersion);
    expect(classifier.classifyImage).toHaveBeenCalledTimes(1);
    expect(ocr.extractText).toHaveBeenCalledTimes(1);
    expect(textModerator.moderateText).toHaveBeenCalledTimes(1);
  });

  it.each(['workout_post_image', 'story_image'] as const)(
    'uses the shared automatic media moderation pipeline for %s',
    async (assetType) => {
      const classifier = safeClassifier();
      const ocr = safeOcr();
      const textModerator = createTextModerator();
      const context = await setup({
        classifier,
        ocr,
        textModerator,
        assetType,
      });

      const row = await context.worker.processOwnedAsset(
        context.userId,
        context.assetId,
      );

      expect(row).toMatchObject({
        assetType,
        state: 'quarantined',
        mediaModerationDecision: 'allow',
        mediaModerationFailureCode: null,
      });
      expect(classifier.classifyImage).toHaveBeenCalledTimes(1);
      expect(classifier.classifyImage).toHaveBeenCalledWith(
        expect.objectContaining({ assetType }),
      );
      expect(ocr.extractText).toHaveBeenCalledTimes(1);
      expect(textModerator.moderateText).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps malformed classifier output private in review_required', async () => {
    const classifier: MediaClassifierProvider = {
      classifyImage: vi.fn().mockResolvedValue({
        status: 'completed',
        provider: 'bad-provider',
        model: 'bad-v1',
        latencyMs: 1,
        output: {
          schemaVersion: 1,
          parserVersion: 1,
          policyVersion: 'social-image-v1',
          categories: [],
          fitnessContexts: [],
          riskContexts: [],
          exactAge: 16,
        },
      }),
    };
    const context = await setup({ classifier });
    const row = await context.worker.processOwnedAsset(
      context.userId,
      context.assetId,
    );

    expect(row).toMatchObject({
      state: 'review_required',
      stateReasonCode: 'moderation_review_required',
      mediaModerationDecision: 'review_required',
      mediaModerationFailureCode: 'classifier_invalid_result',
    });
    expect(row.mediaModerationReasonCodes).toContain(
      'classifier_invalid_result',
    );
    expect(classifier.classifyImage).toHaveBeenCalledTimes(2);
  });

  it('rejects safe-looking pixels when OCR text moderation rejects', async () => {
    const context = await setup({
      textModerator: createTextModerator('reject'),
    });
    const row = await context.worker.processOwnedAsset(
      context.userId,
      context.assetId,
    );

    expect(row.state).toBe('rejected');
    expect(row.mediaModerationDecision).toBe('reject');
    expect(row.mediaModerationReasonCodes).toContain('ocr_rejected');
  });

  it('rejects a stale result after lease recovery without publishing anything', async () => {
    const context = await setup();
    context.store.staleOnComplete = true;
    await expect(
      context.worker.processOwnedAsset(context.userId, context.assetId),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_MODERATION_STALE_RESULT',
    });
    const row = await context.store.getOwnedById(
      context.userId,
      context.assetId,
    );
    expect(row).toMatchObject({
      state: 'quarantined',
      stateReasonCode: 'worker_lease_expired',
      publicDescriptor: null,
      mediaModerationDecision: null,
    });
  });

  it('recovers an expired processing lease and can safely restart', async () => {
    let clock = new Date('2026-08-02T00:01:00.000Z');
    const context = await setup({ clock: () => clock });
    const row = await context.store.getOwnedById(
      context.userId,
      context.assetId,
    );
    const claimed = await context.store.claimOwned({
      assetId: context.assetId,
      userId: context.userId,
      expectedStateVersion: row!.stateVersion,
      processingToken: randomUUID(),
      leaseExpiresAt: new Date('2026-08-02T00:01:30.000Z'),
      now: clock,
    });
    expect(claimed?.state).toBe('processing');

    clock = new Date('2026-08-02T00:01:31.000Z');
    await expect(context.worker.recoverExpiredProcessing()).resolves.toBe(1);
    const recovered = await context.store.getOwnedById(
      context.userId,
      context.assetId,
    );
    expect(recovered).toMatchObject({
      state: 'quarantined',
      stateReasonCode: 'worker_lease_expired',
    });

    const completed = await context.worker.processOwnedAsset(
      context.userId,
      context.assetId,
    );
    expect(completed.mediaModerationDecision).toBe('allow');
  });
});
