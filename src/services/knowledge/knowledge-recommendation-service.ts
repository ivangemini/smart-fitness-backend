import {
  KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  getKnowledgeRecommendationTargetArticleIds,
  knowledgeRecommendationSelectionInputSchema,
  selectKnowledgeRecommendations,
  type KnowledgeRecommendationSelectionResult,
} from '../../modules/knowledge/index.js';
import type { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';

type KnowledgeRecommendationReader = Pick<
  KnowledgeReadRepository,
  'listPublishedCandidatesByArticleIds'
>;

const emptyResult = (): KnowledgeRecommendationSelectionResult => ({
  schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  recommendations: [],
});

export class KnowledgeRecommendationService {
  constructor(private readonly reader: KnowledgeRecommendationReader) {}

  async select(
    input: unknown,
  ): Promise<KnowledgeRecommendationSelectionResult> {
    const parsed = knowledgeRecommendationSelectionInputSchema.safeParse(input);
    if (!parsed.success) return emptyResult();

    const articleIds = getKnowledgeRecommendationTargetArticleIds(parsed.data);
    if (articleIds.length === 0) return emptyResult();

    const candidates = await this.reader.listPublishedCandidatesByArticleIds({
      articleIds,
      locale: parsed.data.locale,
    });
    return selectKnowledgeRecommendations(parsed.data, candidates);
  }
}
