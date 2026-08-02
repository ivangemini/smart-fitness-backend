import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  parseSocialMediaReviewCliArgs,
  writeSocialMediaReviewEvidenceFile,
} from '../src/scripts/social-media-review.js';

describe('Social media review CLI parser', () => {
  it('parses bounded list, decide, and export commands', () => {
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
    expect(
      parseSocialMediaReviewCliArgs([
        'export',
        '--asset-id',
        '00000000-0000-4000-8000-000000000001',
        '--expected-state-version',
        '7',
        '--operator-id',
        'reviewer.one',
        '--output',
        '/tmp/review-evidence.jpg',
      ]),
    ).toEqual({
      command: 'export',
      assetId: '00000000-0000-4000-8000-000000000001',
      expectedStateVersion: 7,
      operatorId: 'reviewer.one',
      output: '/tmp/review-evidence.jpg',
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
    expect(() =>
      parseSocialMediaReviewCliArgs([
        'export',
        '--asset-id',
        '00000000-0000-4000-8000-000000000001',
        '--expected-state-version',
        '7',
        '--operator-id',
        'reviewer.one',
        '--output',
        '\0unsafe',
      ]),
    ).toThrow();
    expect(() => parseSocialMediaReviewCliArgs(['unknown'])).toThrow();
  });
});

describe('Social media review evidence file writer', () => {
  it('creates a private file without overwriting an existing path', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'review-evidence-'));
    const output = join(directory, 'evidence.jpg');
    const body = Buffer.from('review-evidence');

    try {
      await writeSocialMediaReviewEvidenceFile(output, body);

      expect(await readFile(output)).toEqual(body);
      expect((await stat(output)).mode & 0o777).toBe(0o600);
      await expect(
        writeSocialMediaReviewEvidenceFile(output, Buffer.from('replacement')),
      ).rejects.toMatchObject({
        code: 'SOCIAL_MEDIA_REVIEW_EVIDENCE_OUTPUT_EXISTS',
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
