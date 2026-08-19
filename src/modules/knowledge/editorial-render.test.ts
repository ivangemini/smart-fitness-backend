import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
  renderKnowledgeEditorialDraftMarkdown,
  type KnowledgeEditorialArticleDraft,
} from './index.js';

describe('renderKnowledgeEditorialDraftMarkdown', () => {
  it('renders structured sections in provider-returned order', () => {
    const draft: KnowledgeEditorialArticleDraft = {
      schemaVersion: KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
      title: 'Training volume',
      summary: 'A short lesson.',
      sections: [
        {
          kind: 'overview',
          heading: 'Overview',
          bodyMarkdown: 'Volume is one training variable.',
        },
        {
          kind: 'summary',
          heading: 'Summary',
          bodyMarkdown: 'Use volume in context.',
        },
      ],
      claims: [
        {
          id: 'claim_1',
          text: 'Volume is one training variable.',
          evidenceStrength: 'strong',
          sourceIds: ['11111111-1111-4111-8111-111111111111'],
        },
      ],
    };

    expect(renderKnowledgeEditorialDraftMarkdown(draft)).toBe(
      '## Overview\n\nVolume is one training variable.\n\n## Summary\n\nUse volume in context.',
    );
  });
});
