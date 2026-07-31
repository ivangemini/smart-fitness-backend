import { describe, expect, it } from 'vitest';

import { parseSocialModerationCliArgs } from '../src/scripts/social-moderation.js';

describe('social moderation CLI arguments', () => {
  it('parses bounded list defaults and explicit filters', () => {
    expect(parseSocialModerationCliArgs(['list'])).toEqual({
      command: 'list',
      status: 'received',
      limit: 25,
    });
    expect(
      parseSocialModerationCliArgs([
        'list',
        '--status',
        'reviewing',
        '--limit',
        '50',
      ]),
    ).toEqual({ command: 'list', status: 'reviewing', limit: 50 });
  });

  it('parses an explicit transition command', () => {
    expect(
      parseSocialModerationCliArgs([
        'transition',
        '--report-id',
        '11111111-1111-4111-8111-111111111111',
        '--to-status',
        'reviewing',
        '--operator-id',
        'moderator.one',
        '--reason',
        'triage',
      ]),
    ).toEqual({
      command: 'transition',
      reportId: '11111111-1111-4111-8111-111111111111',
      toStatus: 'reviewing',
      operatorId: 'moderator.one',
      reasonCode: 'triage',
    });
  });

  it.each([
    [],
    ['unknown'],
    ['list', '--limit', '0'],
    ['list', '--limit', '101'],
    ['list', '--status', 'unknown'],
    ['list', '--unknown', 'value'],
    ['list', '--limit'],
    ['list', '--limit', '10', '--limit', '20'],
    [
      'transition',
      '--report-id',
      'not-a-uuid',
      '--to-status',
      'reviewing',
      '--operator-id',
      'moderator.one',
      '--reason',
      'triage',
    ],
    [
      'transition',
      '--report-id',
      '11111111-1111-4111-8111-111111111111',
      '--to-status',
      'reviewing',
      '--operator-id',
      'x',
      '--reason',
      'triage',
    ],
    [
      'transition',
      '--report-id',
      '11111111-1111-4111-8111-111111111111',
      '--to-status',
      'reviewing',
      '--operator-id',
      'moderator.one',
      '--reason',
      'free-form',
    ],
  ])('rejects malformed, unknown, duplicate, or unbounded arguments', (args) => {
    expect(() => parseSocialModerationCliArgs(args)).toThrow();
  });
});
