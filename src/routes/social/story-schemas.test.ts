import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createSocialStoryBodySchema,
  socialStoryListQuerySchema,
  socialStoryParamsSchema,
} from './story-schemas.js';

describe('social story route schemas', () => {
  it('accepts the bounded image-only create contract', () => {
    const parsed = createSocialStoryBodySchema.parse({
      schemaVersion: 1,
      idempotencyKey: 'story-create-key-0001',
      image: {
        schemaVersion: 1,
        assetId: randomUUID(),
        expectedStateVersion: 3,
      },
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.image.expectedStateVersion).toBe(3);
  });

  it('rejects unreviewed caption and arbitrary fields', () => {
    expect(() =>
      createSocialStoryBodySchema.parse({
        schemaVersion: 1,
        idempotencyKey: 'story-create-key-0002',
        image: {
          schemaVersion: 1,
          assetId: randomUUID(),
          expectedStateVersion: 1,
        },
        caption: 'not in v1',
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
