import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
  knowledgeLearningStateSchema,
  knowledgeQuizSubmissionSchema,
} from './learning-state.js';

describe('Knowledge learning-state contracts', () => {
  it('represents unseen as absence of positive evidence without inventing revision state', () => {
    const articleId = randomUUID();
    const articleVersionId = randomUUID();
    expect(
      knowledgeLearningStateSchema.parse({
        schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
        articleId,
        articleVersionId,
        locale: 'en',
        version: 1,
        state: 'unseen',
        evidenceState: null,
        readAt: null,
        understoodAt: null,
        understoodQuizItemIds: [],
        revision: 0,
        contentAvailable: true,
        latestArticleVersionId: articleVersionId,
        latestVersion: 1,
        refreshReason: null,
      }),
    ).toMatchObject({ state: 'unseen', revision: 0 });
  });

  it('rejects duplicate quiz identities and unknown trust-boundary fields', () => {
    const quizItemId = randomUUID();
    expect(() =>
      knowledgeQuizSubmissionSchema.parse({
        schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
        answers: [
          { quizItemId, selectedOptionId: 'a' },
          { quizItemId, selectedOptionId: 'b' },
        ],
      }),
    ).toThrow();
    expect(() =>
      knowledgeQuizSubmissionSchema.parse({
        schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
        answers: [{ quizItemId, selectedOptionId: 'a', correct: true }],
      }),
    ).toThrow();
  });
});
