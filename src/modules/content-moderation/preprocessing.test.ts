import { describe, expect, it } from 'vitest';

import {
  isProhibitedSocialUsername,
  preprocessModerationText,
} from './preprocessing.js';

describe('content moderation preprocessing', () => {
  it('normalizes unicode, hidden characters, and whitespace deterministically', () => {
    const first = preprocessModerationText(
      'workout_caption',
      '  Ｇreat\u200B   workout\n today  ',
    );
    const second = preprocessModerationText(
      'workout_caption',
      'Great workout today',
    );

    expect(first.normalizedText).toBe('Great workout today');
    expect(first.contentHash).toBe(second.contentHash);
    expect(first.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('normalizes Story captions under their own moderation surface', () => {
    const result = preprocessModerationText(
      'story_caption',
      '  Great\u200B   session\n today  ',
    );

    expect(result.normalizedText).toBe('Great session today');
    expect(result.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.contentHash).not.toBe(
      preprocessModerationText('workout_caption', result.normalizedText)
        .contentHash,
    );
  });

  it('builds a conservative analysis form without changing stored text', () => {
    const result = preprocessModerationText(
      'workout_comment',
      'Соооооool progress',
    );

    expect(result.normalizedText).toBe('Соооооool progress');
    expect(result.analysisText).toContain('cool progress');
  });

  it('detects bounded deterministic spam signals', () => {
    const result = preprocessModerationText(
      'profile_bio',
      'Double your money https://a.test https://b.test https://c.test https://d.test https://e.test',
    );

    expect(result.signals).toEqual(
      expect.arrayContaining([
        { reasonCode: 'excessive_links', strength: 'reject' },
        { reasonCode: 'obvious_spam_pattern', strength: 'reject' },
      ]),
    );
  });

  it('rejects deterministic reserved usernames including safe confusables', () => {
    expect(isProhibitedSocialUsername('support')).toBe(true);
    expect(isProhibitedSocialUsername('аdmin')).toBe(true);
    expect(isProhibitedSocialUsername('runner_ivan')).toBe(false);
  });

  it('enforces surface-specific bounded lengths', () => {
    expect(() =>
      preprocessModerationText('profile_display_name', 'a'.repeat(81)),
    ).toThrow(RangeError);
    expect(() =>
      preprocessModerationText('story_caption', 'a'.repeat(1001)),
    ).toThrow(RangeError);
    expect(() =>
      preprocessModerationText('story_caption', 'a'.repeat(1000)),
    ).not.toThrow();
  });
});
