import { describe, expect, it } from 'vitest';

import type { SocialStoryRow } from '../../schema/social-stories.js';
import {
  decodeSocialStoryCursor,
  encodeSocialStoryCursor,
} from './social-story-cursor.js';

const row = {
  id: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  mediaAssetId: '00000000-0000-4000-8000-000000000003',
  idempotencyKey: 'story-key-00000001',
  caption: null,
  overlayText: null,
  overlayPlacement: null,
  audience: 'following',
  createdAt: new Date('2026-08-09T12:00:00.000Z'),
  expiresAt: new Date('2026-08-10T12:00:00.000Z'),
  archivedAt: null,
  deletedAt: null,
} satisfies SocialStoryRow;

describe('social story cursor', () => {
  it('round-trips createdAt and id', () => {
    expect(decodeSocialStoryCursor(encodeSocialStoryCursor(row))).toEqual({
      createdAt: row.createdAt,
      id: row.id,
    });
  });

  it('fails closed for malformed cursor payloads', () => {
    expect(decodeSocialStoryCursor('not-base64-json')).toBeNull();
    expect(
      decodeSocialStoryCursor(
        Buffer.from(
          JSON.stringify({ createdAt: 'not-a-date', id: row.id }),
        ).toString('base64url'),
      ),
    ).toBeNull();
    expect(decodeSocialStoryCursor(undefined)).toBeUndefined();
  });
});
