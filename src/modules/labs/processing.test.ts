import { describe, expect, it } from 'vitest';

import {
  assertLabDocumentTransition,
  canTransitionLabDocument,
  InvalidLabDocumentTransitionError,
} from './processing.js';

describe('Labs document processing state machine', () => {
  it('requires review before confirmation', () => {
    expect(canTransitionLabDocument('uploaded', 'processing')).toBe(true);
    expect(canTransitionLabDocument('processing', 'review_required')).toBe(true);
    expect(canTransitionLabDocument('review_required', 'confirmed')).toBe(true);
    expect(canTransitionLabDocument('processing', 'confirmed')).toBe(false);
  });

  it('allows failed and review-required documents to be reprocessed', () => {
    expect(canTransitionLabDocument('failed', 'processing')).toBe(true);
    expect(canTransitionLabDocument('review_required', 'processing')).toBe(true);
  });

  it('keeps confirmed documents terminal', () => {
    expect(canTransitionLabDocument('confirmed', 'processing')).toBe(false);
    expect(() => assertLabDocumentTransition('confirmed', 'processing')).toThrow(
      InvalidLabDocumentTransitionError,
    );
  });
});
