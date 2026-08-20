import {
  KNOWLEDGE_PATH_SCHEMA_VERSION,
  evaluateKnowledgePublication,
  publishedKnowledgeArticleSummarySchema,
  publishedKnowledgePathListSchema,
  publishedKnowledgePathSchema,
  type KnowledgePublicationCandidate,
  type PublishedKnowledgeArticleSummary,
  type PublishedKnowledgePath,
  type PublishedKnowledgePathSummary,
} from '../../modules/knowledge/index.js';
import type {
  KnowledgePathCandidate,
  KnowledgePathRepository,
} from '../../repositories/knowledge-path-repository.js';
import type { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';

const PATH_SCAN_LIMIT = 100;
const PATH_DEFAULT_LIMIT = 50;
const PATH_MAX_LIMIT = 100;

type PathReader = Pick<
  KnowledgePathRepository,
  'listPublishedCandidates' | 'getPublishedCandidateBySlug'
>;
type ArticleReader = Pick<
  KnowledgeReadRepository,
  'listPublishedCandidatesByArticleIds'
>;

const toArticleSummary = (
  candidate: KnowledgePublicationCandidate,
): PublishedKnowledgeArticleSummary | null => {
  if (!candidate.version.publishedAt) return null;
  if (!evaluateKnowledgePublication(candidate).publishable) return null;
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

const toPathSummary = (
  path: PublishedKnowledgePath,
): PublishedKnowledgePathSummary => ({
  schemaVersion: path.schemaVersion,
  pathId: path.pathId,
  pathVersionId: path.pathVersionId,
  slug: path.slug,
  locale: path.locale,
  version: path.version,
  title: path.title,
  summary: path.summary,
  publishedAt: path.publishedAt,
  stepCount: path.stepCount,
});

const buildCurrentArticleMap = (
  candidates: readonly KnowledgePublicationCandidate[],
): Map<string, KnowledgePublicationCandidate> => {
  const result = new Map<string, KnowledgePublicationCandidate>();
  const ambiguous = new Set<string>();
  for (const candidate of candidates) {
    if (result.has(candidate.article.id)) {
      ambiguous.add(candidate.article.id);
      continue;
    }
    result.set(candidate.article.id, candidate);
  }
  for (const articleId of ambiguous) result.delete(articleId);
  return result;
};

const projectPath = (
  candidate: KnowledgePathCandidate,
  articles: ReadonlyMap<string, KnowledgePublicationCandidate>,
): PublishedKnowledgePath | null => {
  if (
    candidate.version.reviewState !== 'approved' ||
    !candidate.version.humanReviewed ||
    candidate.version.publishedAt === null ||
    (candidate.version.locale !== 'en' && candidate.version.locale !== 'ru') ||
    candidate.steps.length === 0 ||
    candidate.steps.length > 64
  ) {
    return null;
  }

  const steps = [...candidate.steps].sort((a, b) => a.position - b.position);
  if (new Set(steps.map((step) => step.articleId)).size !== steps.length) {
    return null;
  }

  const projectedSteps: PublishedKnowledgePath['steps'] = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (!step || step.position !== index + 1) return null;
    const current = articles.get(step.articleId);
    if (
      !current ||
      current.version.id !== step.articleVersionId ||
      current.version.locale !== candidate.version.locale
    ) {
      return null;
    }
    const article = toArticleSummary(current);
    if (!article) return null;
    projectedSteps.push({ position: step.position, article });
  }

  return publishedKnowledgePathSchema.parse({
    schemaVersion: KNOWLEDGE_PATH_SCHEMA_VERSION,
    pathId: candidate.path.id,
    pathVersionId: candidate.version.id,
    slug: candidate.path.slug,
    locale: candidate.version.locale,
    version: candidate.version.version,
    title: candidate.version.title,
    summary: candidate.version.summary,
    publishedAt: candidate.version.publishedAt.toISOString(),
    stepCount: projectedSteps.length,
    steps: projectedSteps,
  });
};

export class KnowledgePathService {
  constructor(
    private readonly paths: PathReader,
    private readonly articles: ArticleReader,
  ) {}

  private async projectMany(
    candidates: readonly KnowledgePathCandidate[],
  ): Promise<PublishedKnowledgePath[]> {
    const articleIds = [
      ...new Set(
        candidates.flatMap((path) =>
          path.steps.map((step) => step.articleId),
        ),
      ),
    ];
    if (articleIds.length === 0) return [];

    const locales = [...new Set(candidates.map((path) => path.version.locale))];
    if (locales.length !== 1 || (locales[0] !== 'en' && locales[0] !== 'ru')) {
      return [];
    }
    const current = await this.articles.listPublishedCandidatesByArticleIds({
      articleIds,
      locale: locales[0],
    });
    const articleMap = buildCurrentArticleMap(current);
    return candidates
      .map((candidate) => projectPath(candidate, articleMap))
      .filter((path): path is PublishedKnowledgePath => path !== null);
  }

  async list(input: {
    locale: 'en' | 'ru';
    limit?: number;
  }): Promise<{
    schemaVersion: typeof KNOWLEDGE_PATH_SCHEMA_VERSION;
    paths: PublishedKnowledgePathSummary[];
  }> {
    const limit = Math.min(
      Math.max(input.limit ?? PATH_DEFAULT_LIMIT, 1),
      PATH_MAX_LIMIT,
    );
    const candidates = await this.paths.listPublishedCandidates({
      locale: input.locale,
      limit: PATH_SCAN_LIMIT,
    });
    const projected = await this.projectMany(candidates);
    return publishedKnowledgePathListSchema.parse({
      schemaVersion: KNOWLEDGE_PATH_SCHEMA_VERSION,
      paths: projected.slice(0, limit).map(toPathSummary),
    });
  }

  async getBySlug(input: {
    slug: string;
    locale: 'en' | 'ru';
  }): Promise<PublishedKnowledgePath | null> {
    const candidate = await this.paths.getPublishedCandidateBySlug(input);
    if (!candidate) return null;
    return (await this.projectMany([candidate]))[0] ?? null;
  }
}
