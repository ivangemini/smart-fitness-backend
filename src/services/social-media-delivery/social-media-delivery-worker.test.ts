import { describe, expect, it } from 'vitest';

import { hasApprovedSocialMediaModeration } from './social-media-delivery-worker.js';

describe('Social media delivery moderation gate', () => {
  it('accepts automatic moderation approval', () => {
    expect(
      hasApprovedSocialMediaModeration({
        mediaModerationDecision: 'allow',
        manualReviewDecision: null,
      }),
    ).toBe(true);
  });

  it('accepts explicit manual review approval', () => {
    expect(
      hasApprovedSocialMediaModeration({
        mediaModerationDecision: 'review_required',
        manualReviewDecision: 'allow',
      }),
    ).toBe(true);
  });

  it('rejects media that has not been approved by either path', () => {
    expect(
      hasApprovedSocialMediaModeration({
        mediaModerationDecision: 'review_required',
        manualReviewDecision: null,
      }),
    ).toBe(false);
  });
});
