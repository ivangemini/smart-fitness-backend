import { describe, expect, it } from 'vitest';

import { parseSocialMediaReviewCliArgs } from '../src/scripts/social-media-review.js';

describe('Social media review CLI parser', () => {
  it('parses bounded list and decide commands', () => {
    expect(parseSocialMediaReviewCliArgs(['list', '--limit', '50'])).toEqual({
      command: 'list',
      limit: 50,
    });
    expect(
      parseSocialMediaReviewCliArgs([
        'decide',
        '--asset-id',
        '00000000-0000-4000-8000-000000000001',
        '--expected-state-version',
        '7',
        '--action',
        'approve',
        '--operator-id',
        'reviewer.one',
        '--reason',
        'fitness_context_allowed',
      ]),
    ).toEqual({
      command: 'decide',
      assetId: '00000000-0000-4000-8000-000000000001',
      expectedStateVersion: 7,
      action: 'approve',
      operatorId: 'reviewer.one',
      reasonCode: 'fitness_context_allowed',
    });
  });

  it('rejects unknown, duplicate, incomplete, and unbounded options', () => {
    expect(() =>
      parseSocialMediaReviewCliArgs(['list', '--limit', '101']),
    ).toThrow();
    expect(() =>
      parseSocialMediaReviewCliArgs(['list', '--other', '1']),
    ).toThrow();
    expect(() =>
      parseSocialMediaReviewCliArgs(['list', '--limit', '1', '--limit', '2']),
    ).toThrow();
    expect(() =>
      parseSocialMediaReviewCliArgs(['decide', '--asset-id']),
    ).toThrow();
    expect(() => parseSocialMediaReviewCliArgs(['unknown'])).toThrow();
  });
});
