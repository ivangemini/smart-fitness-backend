import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  isSocialMediaLifecycleTerminalState,
  isSocialMediaPipelineTerminalState,
  socialMediaAssetInternalDtoSchema,
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
  type SocialMediaState,
} from './contracts.js';
import {
  assertSocialMediaStateTransition,
  canTransitionSocialMediaState,
  SocialMediaStateTransitionError,
} from './state-machine.js';

const assetId = randomUUID();
const descriptor: SocialMediaPublicDescriptor = {
  schemaVersion: 1,
  assetId,
  assetType: 'avatar',
  width: 512,
  height: 512,
  aspectRatio: 1,
  placeholder: { type: 'blurhash', value: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' },
  variants: Object.fromEntries(
    (
      [
        ['avatar_64', 64],
        ['avatar_128', 128],
        ['avatar_256', 256],
        ['avatar_512', 512],
      ] as const
    ).map(([name, size]) => {
      const contentHash = 'a'.repeat(64);
      return [
        name,
        {
          width: size,
          height: size,
          mimeType: 'image/jpeg' as const,
          contentHash,
          url: `https://media.example.test/public/social-media/v1/${assetId}/${name}/${contentHash}.jpg`,
        },
      ];
    }),
  ) as SocialMediaPublicDescriptor['variants'],
};

describe('Social media lifecycle state machine', () => {
  it.each<
    [SocialMediaState, SocialMediaState, string | null, boolean, boolean]
  >([
    ['upload_pending', 'quarantined', null, false, false],
    ['quarantined', 'processing', null, false, false],
    ['processing', 'quarantined', null, true, false],
    ['processing', 'quarantined', 'worker_lease_expired', true, false],
    ['processing', 'quarantined', 'delivery_generation_failed', true, false],
    [
      'processing',
      'review_required',
      'moderation_review_required',
      true,
      false,
    ],
    ['processing', 'approved', null, true, true],
    ['processing', 'rejected', 'moderation_rejected', true, false],
    ['processing', 'failed', 'processing_failed', true, false],
    ['review_required', 'quarantined', null, false, false],
    ['review_required', 'approved', null, false, true],
    ['review_required', 'rejected', 'moderation_rejected', false, false],
    ['approved', 'deleted', 'user_deleted', false, false],
    ['rejected', 'deleted', 'user_deleted', false, false],
    ['failed', 'upload_pending', null, false, false],
  ])(
    'allows %s -> %s',
    (from, to, reasonCode, hasProcessingToken, hasPublicDescriptor) => {
      expect(canTransitionSocialMediaState(from, to)).toBe(true);
      expect(() =>
        assertSocialMediaStateTransition({
          from,
          to,
          reasonCode: reasonCode as never,
          hasProcessingToken,
          hasPublicDescriptor,
        }),
      ).not.toThrow();
    },
  );

  it('rejects unsupported, unowned worker, and incomplete approval transitions', () => {
    expect(() =>
      assertSocialMediaStateTransition({
        from: 'approved',
        to: 'processing',
        reasonCode: null,
        hasProcessingToken: false,
        hasPublicDescriptor: false,
      }),
    ).toThrow(SocialMediaStateTransitionError);
    expect(() =>
      assertSocialMediaStateTransition({
        from: 'processing',
        to: 'approved',
        reasonCode: null,
        hasProcessingToken: false,
        hasPublicDescriptor: true,
      }),
    ).toThrow('processing token');
    expect(() =>
      assertSocialMediaStateTransition({
        from: 'processing',
        to: 'approved',
        reasonCode: null,
        hasProcessingToken: true,
        hasPublicDescriptor: false,
      }),
    ).toThrow('public descriptor');
  });

  it('keeps uncertain and failed decisions non-public and marks only deletion lifecycle-terminal', () => {
    expect(isSocialMediaPipelineTerminalState('review_required')).toBe(true);
    expect(isSocialMediaPipelineTerminalState('failed')).toBe(true);
    expect(isSocialMediaLifecycleTerminalState('review_required')).toBe(false);
    expect(isSocialMediaLifecycleTerminalState('deleted')).toBe(true);
  });
});

describe('Social media DTO contracts', () => {
  it('accepts a strict descriptor with named immutable variants', () => {
    expect(socialMediaPublicDescriptorSchema.parse(descriptor)).toEqual(
      descriptor,
    );
  });

  it('rejects arbitrary variant names, mismatched dimensions, and cross-type variants', () => {
    expect(() =>
      socialMediaPublicDescriptorSchema.parse({
        ...descriptor,
        variants: {
          original: descriptor.variants.avatar_512,
        },
      }),
    ).toThrow();
    expect(() =>
      socialMediaPublicDescriptorSchema.parse({
        ...descriptor,
        aspectRatio: 2,
      }),
    ).toThrow('aspect ratio');
    expect(() =>
      socialMediaPublicDescriptorSchema.parse({
        ...descriptor,
        assetType: 'workout_post_image',
      }),
    ).toThrow('another asset type');
  });

  it('keeps processing tokens and owner storage details outside the DTO', () => {
    const now = new Date().toISOString();
    const parsed = socialMediaAssetInternalDtoSchema.parse({
      schemaVersion: 1,
      assetId,
      ownerId: randomUUID(),
      assetType: 'avatar',
      state: 'approved',
      stateVersion: 4,
      stateReasonCode: null,
      processingLeaseExpiresAt: null,
      publicDescriptor: descriptor,
      retentionUntil: null,
      createdAt: now,
      updatedAt: now,
      lastTransitionAt: now,
      quarantinedAt: now,
      processingStartedAt: now,
      reviewRequiredAt: null,
      approvedAt: now,
      rejectedAt: null,
      failedAt: null,
      deletedAt: null,
    });
    expect(parsed).not.toHaveProperty('processingToken');
    expect(parsed).not.toHaveProperty('objectKey');
    expect(parsed).not.toHaveProperty('bytes');
  });
});
