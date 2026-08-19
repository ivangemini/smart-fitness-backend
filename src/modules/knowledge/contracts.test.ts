import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  knowledgeQuizItemSchema,
  knowledgeSourceSchema,
} from './contracts.js';

describe('knowledge contracts', () => {
  it('requires a canonical source to include a stable URL or DOI', () => {
    const base = {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: '40000000-0000-4000-8000-000000000001',
      sourceType: 'systematic_review' as const,
      title: 'Protein review',
      publisher: 'Example Journal',
      publishedAt: '2025-01-01T00:00:00.000Z',
      allowlisted: true,
    };

    expect(
      knowledgeSourceSchema.safeParse({
        ...base,
        url: 'https://example.com/protein-review',
        doi: null,
      }).success,
    ).toBe(true);
    expect(
      knowledgeSourceSchema.safeParse({
        ...base,
        url: null,
        doi: '10.1000/example',
      }).success,
    ).toBe(true);
    expect(
      knowledgeSourceSchema.safeParse({
        ...base,
        url: null,
        doi: null,
      }).success,
    ).toBe(false);
  });

  it('requires a quiz answer key to reference one of exactly four unique options', () => {
    const base = {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: '10000000-0000-4000-8000-000000000001',
      articleVersionId: '20000000-0000-4000-8000-000000000001',
      conceptIds: ['rir'],
      claimIds: ['30000000-0000-4000-8000-000000000001'],
      questionType: 'application' as const,
      question:
        'An athlete estimates two repetitions remained. Which RIR best matches that estimate?',
      options: [
        {
          id: 'a',
          label: 'RIR 0',
          feedback: 'RIR 0 represents no estimated repetitions remaining.',
        },
        {
          id: 'b',
          label: 'RIR 1',
          feedback:
            'RIR 1 represents roughly one estimated repetition remaining.',
        },
        {
          id: 'c',
          label: 'RIR 2',
          feedback:
            'RIR 2 represents roughly two estimated repetitions remaining.',
        },
        {
          id: 'd',
          label: 'RIR 4',
          feedback:
            'RIR 4 represents roughly four estimated repetitions remaining.',
        },
      ],
      correctOptionId: 'c',
      reviewState: 'approved' as const,
      humanReviewed: false,
    };

    expect(knowledgeQuizItemSchema.parse(base).correctOptionId).toBe('c');
    expect(
      knowledgeQuizItemSchema.safeParse({
        ...base,
        correctOptionId: 'missing',
      }).success,
    ).toBe(false);
    expect(
      knowledgeQuizItemSchema.safeParse({
        ...base,
        options: [
          base.options[0],
          base.options[0],
          base.options[2],
          base.options[3],
        ],
      }).success,
    ).toBe(false);
  });
});
