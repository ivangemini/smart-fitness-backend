import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
  KnowledgeEditorialPreflightError,
  runKnowledgeEditorialPipeline,
  type KnowledgeEditorialArticleDraft,
  type KnowledgeEditorialClaimVerification,
  type KnowledgeEditorialEvidencePack,
  type KnowledgeEditorialModelClient,
  type KnowledgeEditorialQuizDraft,
  type KnowledgeEditorialQuizValidation,
} from './index.js';
import { KNOWLEDGE_SCHEMA_VERSION } from './contracts.js';

const sourceId = '11111111-1111-4111-8111-111111111111';
const articleId = '22222222-2222-4222-8222-222222222222';

const evidencePack = (
  overrides: Partial<KnowledgeEditorialEvidencePack> = {},
): KnowledgeEditorialEvidencePack => ({
  schemaVersion: KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
  articleId,
  locale: 'en',
  format: 'quick_lesson',
  riskTier: 'tier_1',
  primaryConceptId: 'protein_basics',
  conceptIds: ['protein_basics'],
  learningObjectives: [
    'Explain what dietary protein supplies and why that matters.',
  ],
  requiredSections: [
    'overview',
    'evidence',
    'practical_application',
    'summary',
  ],
  sources: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: sourceId,
      sourceType: 'systematic_review',
      title: 'Protein review',
      publisher: 'Example Journal',
      publishedAt: '2025-01-01T00:00:00.000Z',
      url: 'https://example.com/protein-review',
      doi: null,
      allowlisted: true,
    },
  ],
  excerpts: [
    {
      id: 'excerpt_1',
      sourceId,
      text: 'Dietary protein supplies amino acids used in human tissues.',
      locator: 'Results section',
    },
  ],
  ...overrides,
});

const draft = (): KnowledgeEditorialArticleDraft => ({
  schemaVersion: KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
  title: 'Protein basics',
  summary: 'A concise introduction to dietary protein.',
  sections: [
    {
      kind: 'overview',
      heading: 'What protein is',
      bodyMarkdown: 'Dietary protein supplies amino acids.',
    },
    {
      kind: 'evidence',
      heading: 'What the evidence shows',
      bodyMarkdown:
        'Reviewed evidence supports this basic physiological role.',
    },
    {
      kind: 'practical_application',
      heading: 'What this means in practice',
      bodyMarkdown:
        'Use total daily protein intake as the primary planning variable.',
    },
    {
      kind: 'summary',
      heading: 'Summary',
      bodyMarkdown: 'Protein supplies amino acids and supports tissue needs.',
    },
  ],
  claims: [
    {
      id: 'claim_1',
      text: 'Dietary protein supplies amino acids.',
      evidenceStrength: 'strong',
      sourceIds: [sourceId],
    },
  ],
});

const verifications = (): KnowledgeEditorialClaimVerification[] => [
  {
    claimId: 'claim_1',
    verdict: 'supported',
    supportingSourceIds: [sourceId],
    issueCodes: [],
  },
];

const quizDraft = (): KnowledgeEditorialQuizDraft => ({
  schemaVersion: KNOWLEDGE_EDITORIAL_SCHEMA_VERSION,
  items: [
    {
      id: 'quiz_1',
      conceptIds: ['protein_basics'],
      claimIds: ['claim_1'],
      questionType: 'recall',
      question: 'What does dietary protein supply?',
      options: [
        { id: 'a', label: 'Amino acids', feedback: 'Correct.' },
        { id: 'b', label: 'Only water', feedback: 'Not correct.' },
        { id: 'c', label: 'Only minerals', feedback: 'Not correct.' },
        { id: 'd', label: 'Only glucose', feedback: 'Not correct.' },
      ],
      correctOptionId: 'a',
    },
  ],
});

const quizValidations = (): KnowledgeEditorialQuizValidation[] => [
  {
    quizItemId: 'quiz_1',
    verdict: 'valid',
    issueCodes: [],
  },
];

const client = (input?: {
  articleDraft?: KnowledgeEditorialArticleDraft;
  claimVerifications?: KnowledgeEditorialClaimVerification[];
  quiz?: KnowledgeEditorialQuizDraft;
  quizValidations?: KnowledgeEditorialQuizValidation[];
}): KnowledgeEditorialModelClient => ({
  generateArticleDraft: vi
    .fn()
    .mockResolvedValue(input?.articleDraft ?? draft()),
  verifyClaims: vi
    .fn()
    .mockResolvedValue(input?.claimVerifications ?? verifications()),
  generateQuiz: vi.fn().mockResolvedValue(input?.quiz ?? quizDraft()),
  validateQuiz: vi
    .fn()
    .mockResolvedValue(input?.quizValidations ?? quizValidations()),
});

describe('runKnowledgeEditorialPipeline', () => {
  it(
    'produces review-ready output without creating canonical approval authority',
    async () => {
      const modelClient = client();
      const result = await runKnowledgeEditorialPipeline({
        modelClient,
        evidencePack: evidencePack(),
      });

      expect(result.decision).toEqual({
        status: 'review_ready',
        humanReviewRequired: false,
        issues: [],
      });
      expect(result.draft).not.toHaveProperty('reviewState');
      expect(result.draft).not.toHaveProperty('publishedAt');
      expect(modelClient.generateArticleDraft).toHaveBeenCalledTimes(1);
      expect(modelClient.verifyClaims).toHaveBeenCalledTimes(1);
      expect(modelClient.generateQuiz).toHaveBeenCalledTimes(1);
      expect(modelClient.validateQuiz).toHaveBeenCalledTimes(1);
    },
  );

  it('blocks a draft that omits a required editorial section', async () => {
    const incompleteDraft = draft();
    incompleteDraft.sections = incompleteDraft.sections.filter(
      (section) => section.kind !== 'evidence',
    );

    const result = await runKnowledgeEditorialPipeline({
      modelClient: client({ articleDraft: incompleteDraft }),
      evidencePack: evidencePack(),
    });

    expect(result.decision.status).toBe('blocked');
    expect(result.decision.issues).toContainEqual({
      code: 'required_section_missing',
      referenceId: 'evidence',
    });
  });

  it(
    'blocks unsupported claims even when downstream quiz validation says valid',
    async () => {
      const result = await runKnowledgeEditorialPipeline({
        modelClient: client({
          claimVerifications: [
            {
              claimId: 'claim_1',
              verdict: 'unsupported',
              supportingSourceIds: [],
              issueCodes: ['insufficient_evidence'],
            },
          ],
        }),
        evidencePack: evidencePack(),
      });

      expect(result.decision.status).toBe('blocked');
      expect(result.decision.issues).toContainEqual({
        code: 'claim_unsupported',
        referenceId: 'claim_1',
      });
    },
  );

  it('rejects non-allowlisted evidence before the first model call', async () => {
    const pack = evidencePack();
    pack.sources[0] = { ...pack.sources[0]!, allowlisted: false };
    const modelClient = client();

    await expect(
      runKnowledgeEditorialPipeline({ modelClient, evidencePack: pack }),
    ).rejects.toMatchObject<Partial<KnowledgeEditorialPreflightError>>({
      name: 'KnowledgeEditorialPreflightError',
      issues: [{ code: 'source_not_allowlisted', referenceId: sourceId }],
    });
    expect(modelClient.generateArticleDraft).not.toHaveBeenCalled();
    expect(modelClient.verifyClaims).not.toHaveBeenCalled();
    expect(modelClient.generateQuiz).not.toHaveBeenCalled();
    expect(modelClient.validateQuiz).not.toHaveBeenCalled();
  });

  it(
    'marks Tier-3 material as requiring human review even when automated checks pass',
    async () => {
      const result = await runKnowledgeEditorialPipeline({
        modelClient: client(),
        evidencePack: evidencePack({ riskTier: 'tier_3' }),
      });

      expect(result.decision).toEqual({
        status: 'review_ready',
        humanReviewRequired: true,
        issues: [],
      });
    },
  );

  it(
    'rejects duplicate claim verification identities at the provider boundary',
    async () => {
      await expect(
        runKnowledgeEditorialPipeline({
          modelClient: client({
            claimVerifications: [...verifications(), ...verifications()],
          }),
          evidencePack: evidencePack(),
        }),
      ).rejects.toThrow();
    },
  );

  it('rejects malformed generated quiz output at the provider boundary', async () => {
    const malformedQuiz = quizDraft();
    malformedQuiz.items[0]!.options[1] = {
      ...malformedQuiz.items[0]!.options[1]!,
      id: 'a',
    };

    await expect(
      runKnowledgeEditorialPipeline({
        modelClient: client({ quiz: malformedQuiz }),
        evidencePack: evidencePack(),
      }),
    ).rejects.toThrow();
  });
});
