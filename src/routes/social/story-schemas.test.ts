import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createSocialStoryBodySchema,
  socialStoryListQuerySchema,
  socialStoryParamsSchema,
} from './story-schemas.js';

describe('social story route schemas', () => {
  it('accepts the bounded image create contract with an optional caption', () => {
    const parsed = createSocialStoryBodySchema.parse({
      schemaVersion: 1,
      idempotencyKey: 'story-create-key-0001',
      caption: '  Training done  ',
      image: {
        schemaVersion: 1,
        assetId: randomUUID(),
        expectedStateVersion: 3,
      },
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.caption).toBe('Training done');
    expect(parsed.image.expectedStateVersion).toBe(3);
  });

  it('rejects blank, oversized, and arbitrary Story fields', () => {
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
      createSocialStoryBodySchema.parse({ ...base, overlay: 'not reviewed' }),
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
