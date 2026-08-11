import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createSocialStoryBodySchema,
  socialStoryListQuerySchema,
  socialStoryParamsSchema,
} from './story-schemas.js';

describe('social story route schemas', () => {
  it('accepts optional caption and one bounded text overlay', () => {
    const parsed = createSocialStoryBodySchema.parse({
      schemaVersion: 1,
      idempotencyKey: 'story-create-key-0001',
      caption: '  Training done  ',
      overlay: {
        schemaVersion: 1,
        text: '  New PR  ',
        placement: 'center',
      },
      image: {
        schemaVersion: 1,
        assetId: randomUUID(),
        expectedStateVersion: 3,
      },
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.caption).toBe('Training done');
    expect(parsed.overlay).toEqual({
      schemaVersion: 1,
      text: 'New PR',
      placement: 'center',
    });
    expect(parsed.image.expectedStateVersion).toBe(3);
  });

  it('rejects blank, oversized, arbitrary, and unsupported overlay fields', () => {
    const base = {
      schemaVersion: 1 as const,
      idempotencyKey: 'story-create-key-0002',
      image: {
        schemaVersion: 1 as const,
        assetId: randomUUID(),
        expectedStateVersion: 1,
      },
    };
    expect(() =>
      createSocialStoryBodySchema.parse({ ...base, caption: '   ' }),
    ).toThrow();
    expect(() =>
      createSocialStoryBodySchema.parse({ ...base, caption: 'x'.repeat(1001) }),
    ).toThrow();
    expect(() =>
      createSocialStoryBodySchema.parse({
        ...base,
        overlay: { schemaVersion: 1, text: '   ', placement: 'top' },
      }),
    ).toThrow();
    expect(() =>
      createSocialStoryBodySchema.parse({
        ...base,
        overlay: {
          schemaVersion: 1,
          text: 'x'.repeat(281),
          placement: 'bottom',
        },
      }),
    ).toThrow();
    expect(() =>
      createSocialStoryBodySchema.parse({
        ...base,
        overlay: { schemaVersion: 1, text: 'Lift', placement: 'free' },
      }),
    ).toThrow();
    expect(() =>
      createSocialStoryBodySchema.parse({
        ...base,
        overlay: {
          schemaVersion: 1,
          text: 'Lift',
          placement: 'top',
          color: '#fff',
        },
      }),
    ).toThrow();
  });

  it('validates ids and bounded pagination', () => {
    expect(
      socialStoryParamsSchema.parse({ storyId: randomUUID() }).storyId,
    ).toBeTruthy();
    expect(socialStoryListQuerySchema.parse({}).limit).toBe(20);
    expect(() => socialStoryListQuerySchema.parse({ limit: 51 })).toThrow();
    expect(() => socialStoryParamsSchema.parse({ storyId: 'bad' })).toThrow();
  });
});
