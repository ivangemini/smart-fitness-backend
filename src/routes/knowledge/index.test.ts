import { describe, expect, it } from 'vitest';

import { knowledgeListQuerySchema } from './index.js';

describe('Knowledge reader query', () => {
  it('accepts bounded category, concept, search, and limit filters', () => {
    expect(
      knowledgeListQuerySchema.parse({
        category: 'training',
        conceptId: 'rir',
        query: '  repetitions in reserve  ',
        limit: '20',
      }),
    ).toEqual({
      locale: 'en',
      category: 'training',
      conceptId: 'rir',
      query: 'repetitions in reserve',
      limit: 20,
    });
  });

  it(
    'rejects unknown categories, invalid concept ids, oversized search, and unknown keys',
    () => {
      expect(() =>
        knowledgeListQuerySchema.parse({ category: 'medical' }),
      ).toThrow();
      expect(() =>
        knowledgeListQuerySchema.parse({ conceptId: 'RIR Basics' }),
      ).toThrow();
      expect(() =>
        knowledgeListQuerySchema.parse({ query: 'x'.repeat(81) }),
      ).toThrow();
      expect(() => knowledgeListQuerySchema.parse({ limit: 201 })).toThrow();
      expect(() =>
        knowledgeListQuerySchema.parse({ arbitrary: 'value' }),
      ).toThrow();
    },
  );
});
