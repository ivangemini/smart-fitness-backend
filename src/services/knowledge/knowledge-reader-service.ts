import {
  evaluateKnowledgePublication,
  publishedKnowledgeArticleListSchema,
  publishedKnowledgeArticleSchema,
  publishedKnowledgeArticleSummarySchema,
  type KnowledgePublicationCandidate,
  type PublishedKnowledgeArticle,
  type PublishedKnowledgeArticleSummary,
} from '../../modules/knowledge/index.js';
import type { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';

const toSummary = (
  candidate: KnowledgePublicationCandidate,
): PublishedKnowledgeArticleSummary | null => {
  if (!evaluateKnowledgePublication(candidate).publishable) return null;
  if (!candidate.version.publishedAt) return null;

  return publishedKnowledgeArticleSummarySchema.parse({
    schemaVersion: candidate.version.schemaVersion,
    articleId: candidate.article.id,
    articleVersionId: candidate.version.id,
    slug: candidate.article.slug,
    locale: candidate.version.locale,
    version: candidate.version.version,
    primaryConceptId: candidate.article.primaryConceptId,
    conceptIds: candidate.version.conceptIds,
    category: candidate.article.category,
    format: candidate.article.format,
    riskTier: candidate.article.riskTier,
    title: candidate.version.title,
    summary: candidate.version.summary,
    publishedAt: candidate.version.publishedAt,
  });
};

const toArticle = (
  candidate: KnowledgePublicationCandidate,
): PublishedKnowledgeArticle | null => {
  const summary = toSummary(candidate);
  if (!summary) return null;

  const sourceById = new Map(candidate.sources.map((source) => [source.id, source]));

  return publishedKnowledgeArticleSchema.parse({
    ...summary,
    bodyMarkdown: candidate.version.bodyMarkdown,
    claims: candidate.claims.map((claim) => ({
      id: claim.id,
      text: claim.text,
      evidenceStrength: claim.evidenceStrength,
      sources: claim.sourceIds.map((sourceId) => {
        const source = sourceById.get(sourceId);
        if (!source) {
          throw new Error(`Missing Knowledge source ${sourceId}`);
        }
        return {
          id: source.id,
          sourceType: source.sourceType,
          title: source.title,
          publisher: source.publisher,
          publishedAt: source.publishedAt,
          url: source.url,
          doi: source.doi,
        };
      }),
    })),
    quizItems: candidate.quizItems.map((item) => ({
      id: item.id,
      conceptIds: item.conceptIds,
      questionType: item.questionType,
      question: item.question,
      options: item.options.map((option) => ({
        id: option.id,
        label: option.label,
      })),
    })),
  });
};

export class KnowledgeReaderService {
  constructor(
    private readonly reads: Pick<
      KnowledgeReadRepository,
      'listPublishedCandidates' | 'getPublishedCandidateBySlug'
    >,
  ) {}

  async list(input: {
    locale: 'en' | 'ru';
    limit?: number;
  }): Promise<{ articles: PublishedKnowledgeArticleSummary[] }> {
    const candidates = await this.reads.listPublishedCandidates(input);
    return publishedKnowledgeArticleListSchema.parse({
      articles: candidates
        .map(toSummary)
        .filter(
          (article): article is PublishedKnowledgeArticleSummary =>
            article !== null,
        ),
    });
  }

  async getBySlug(input: {
    slug: string;
    locale: 'en' | 'ru';
  }): Promise<PublishedKnowledgeArticle | null> {
    const candidate = await this.reads.getPublishedCandidateBySlug(input);
    return candidate ? toArticle(candidate) : null;
  }
}
