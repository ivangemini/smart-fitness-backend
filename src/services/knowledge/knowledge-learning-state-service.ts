import { AppError } from '../../lib/errors.js';
import {
  KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
  evaluateKnowledgePublication,
  evaluateKnowledgeQuizSelection,
  knowledgeLocaleSchema,
  prepareKnowledgeQuizBank,
  type KnowledgeLearningState,
  type KnowledgePublicationCandidate,
  type KnowledgeQuizSubmission,
  type KnowledgeQuizSubmissionResult,
} from '../../modules/knowledge/index.js';
import type {
  KnowledgeArticleVersionMetadata,
  KnowledgeLearningStateRecord,
  KnowledgeLearningStateRepository,
} from '../../repositories/knowledge-learning-state-repository.js';
import type { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';

const MAX_QUIZ_ITEMS = 64;

type StateList = {
  schemaVersion: typeof KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION;
  states: KnowledgeLearningState[];
};

type KnowledgeLearningStateReader = Pick<
  KnowledgeReadRepository,
  'getPublishedCandidateBySlug' | 'listPublishedCandidatesByArticleIds'
>;

type KnowledgeLearningStateStore = Pick<
  KnowledgeLearningStateRepository,
  | 'getArticleVersionMetadata'
  | 'getForUserVersion'
  | 'listForUser'
  | 'markRead'
  | 'markUnderstood'
>;

const isPublicationEligible = (
  candidate: KnowledgePublicationCandidate | null,
): candidate is KnowledgePublicationCandidate =>
  candidate !== null &&
  candidate.version.publishedAt !== null &&
  evaluateKnowledgePublication(candidate).publishable;

const evidenceStateOf = (
  record: KnowledgeLearningStateRecord | null,
): 'read' | 'understood' | null =>
  record ? (record.understoodAt ? 'understood' : 'read') : null;

export class KnowledgeLearningStateService {
  constructor(
    private readonly reader: KnowledgeLearningStateReader,
    private readonly states: KnowledgeLearningStateStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async getLatestEligibleCandidate(
    metadata: KnowledgeArticleVersionMetadata,
  ): Promise<KnowledgePublicationCandidate | null> {
    const locale = knowledgeLocaleSchema.parse(metadata.version.locale);
    const candidate = await this.reader.getPublishedCandidateBySlug({
      slug: metadata.article.slug,
      locale,
    });
    return isPublicationEligible(candidate) ? candidate : null;
  }

  private toStateView(input: {
    metadata: KnowledgeArticleVersionMetadata;
    record: KnowledgeLearningStateRecord | null;
    latest: KnowledgePublicationCandidate | null;
  }): KnowledgeLearningState {
    const { metadata, record, latest } = input;
    const contentAvailable = latest?.version.id === metadata.version.id;
    const newerVersion =
      record !== null &&
      latest !== null &&
      latest.version.version > metadata.version.version
        ? latest
        : null;
    const evidenceState = evidenceStateOf(record);

    return {
      schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
      articleId: metadata.article.id,
      articleVersionId: metadata.version.id,
      locale: knowledgeLocaleSchema.parse(metadata.version.locale),
      version: metadata.version.version,
      state: newerVersion ? 'refresh_useful' : (evidenceState ?? 'unseen'),
      evidenceState,
      readAt: record?.readAt.toISOString() ?? null,
      understoodAt: record?.understoodAt?.toISOString() ?? null,
      understoodQuizItemIds: record?.understoodQuizItemIds ?? [],
      revision: record?.revision ?? 0,
      contentAvailable,
      latestArticleVersionId: latest?.version.id ?? null,
      latestVersion: latest?.version.version ?? null,
      refreshReason: newerVersion ? 'newer_published_version' : null,
    };
  }

  async list(input: { userId: string; limit?: number }): Promise<StateList> {
    const rows = await this.states.listForUser(
      input.userId,
      input.limit ?? 200,
    );
    if (rows.length === 0) {
      return {
        schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
        states: [],
      };
    }

    const latestByArticleLocale = new Map<
      string,
      KnowledgePublicationCandidate
    >();
    for (const locale of ['en', 'ru'] as const) {
      const articleIds = [
        ...new Set(
          rows
            .filter(
              ({ version }) =>
                knowledgeLocaleSchema.parse(version.locale) === locale,
            )
            .map(({ article }) => article.id),
        ),
      ];
      if (articleIds.length === 0) continue;

      const published =
        await this.reader.listPublishedCandidatesByArticleIds({
          articleIds,
          locale,
        });
      for (const candidate of published) {
        if (isPublicationEligible(candidate)) {
          latestByArticleLocale.set(
            `${candidate.article.id}:${candidate.version.locale}`,
            candidate,
          );
        }
      }
    }

    return {
      schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
      states: rows.map(({ article, state, version }) =>
        this.toStateView({
          metadata: { article, version },
          record: state,
          latest:
            latestByArticleLocale.get(`${article.id}:${version.locale}`) ??
            null,
        }),
      ),
    };
  }

  async get(input: {
    userId: string;
    articleVersionId: string;
  }): Promise<KnowledgeLearningState> {
    const [metadata, record] = await Promise.all([
      this.states.getArticleVersionMetadata(input.articleVersionId),
      this.states.getForUserVersion(input.userId, input.articleVersionId),
    ]);
    if (!metadata) {
      throw new AppError(
        404,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_FOUND',
        'Knowledge article version not found',
      );
    }
    if (record && record.articleId !== metadata.article.id) {
      throw new AppError(
        409,
        'KNOWLEDGE_LEARNING_STATE_IDENTITY_INVALID',
        'Knowledge learning-state identity is invalid',
      );
    }

    const latest = await this.getLatestEligibleCandidate(metadata);
    if (!record && latest?.version.id !== metadata.version.id) {
      throw new AppError(
        404,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_FOUND',
        'Knowledge article version not found',
      );
    }
    return this.toStateView({ metadata, record, latest });
  }

  async markRead(input: {
    userId: string;
    articleVersionId: string;
  }): Promise<KnowledgeLearningState> {
    const metadata = await this.states.getArticleVersionMetadata(
      input.articleVersionId,
    );
    if (!metadata) {
      throw new AppError(
        404,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_FOUND',
        'Knowledge article version not found',
      );
    }
    const latest = await this.getLatestEligibleCandidate(metadata);
    if (latest?.version.id !== metadata.version.id) {
      throw new AppError(
        409,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_AVAILABLE',
        'Knowledge article version is stale or unavailable for learning evidence',
      );
    }

    const record = await this.states.markRead({
      userId: input.userId,
      articleId: metadata.article.id,
      articleVersionId: metadata.version.id,
      now: this.now(),
    });
    return this.toStateView({ metadata, record, latest });
  }

  async evaluateQuiz(input: {
    userId: string;
    articleVersionId: string;
    submission: KnowledgeQuizSubmission;
  }): Promise<KnowledgeQuizSubmissionResult> {
    const metadata = await this.states.getArticleVersionMetadata(
      input.articleVersionId,
    );
    if (!metadata) {
      throw new AppError(
        404,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_FOUND',
        'Knowledge article version not found',
      );
    }
    const candidate = await this.getLatestEligibleCandidate(metadata);
    if (candidate?.version.id !== metadata.version.id) {
      throw new AppError(
        409,
        'KNOWLEDGE_ARTICLE_VERSION_NOT_AVAILABLE',
        'Knowledge article version is stale or unavailable for quiz evaluation',
      );
    }

    const existing = await this.states.getForUserVersion(
      input.userId,
      input.articleVersionId,
    );
    if (!existing) {
      throw new AppError(
        409,
        'KNOWLEDGE_READ_REQUIRED',
        'Mark the exact article version read before submitting its quiz',
      );
    }
    if (existing.articleId !== metadata.article.id) {
      throw new AppError(
        409,
        'KNOWLEDGE_LEARNING_STATE_IDENTITY_INVALID',
        'Knowledge learning-state identity is invalid',
      );
    }

    if (
      candidate.quizItems.length === 0 ||
      candidate.quizItems.length > MAX_QUIZ_ITEMS
    ) {
      throw new AppError(
        409,
        'KNOWLEDGE_QUIZ_NOT_AVAILABLE',
        'Knowledge quiz is not available',
      );
    }
    const prepared = prepareKnowledgeQuizBank(candidate);
    const bank = prepared.bank;
    if (!bank) {
      throw new AppError(
        409,
        'KNOWLEDGE_QUIZ_NOT_AVAILABLE',
        'Knowledge quiz is not available',
      );
    }

    const expectedIds = candidate.quizItems
      .map((item) => item.id)
      .slice()
      .sort();
    const submittedIds = input.submission.answers
      .map((answer) => answer.quizItemId)
      .slice()
      .sort();
    if (
      expectedIds.length !== submittedIds.length ||
      expectedIds.some((id, index) => id !== submittedIds[index])
    ) {
      throw new AppError(
        400,
        'KNOWLEDGE_QUIZ_SUBMISSION_INVALID',
        'Quiz submission must cover every reviewed quiz item exactly once',
      );
    }

    const evaluations = input.submission.answers.map((answer) => {
      const evaluation = evaluateKnowledgeQuizSelection({
        bank,
        quizItemId: answer.quizItemId,
        selectedOptionId: answer.selectedOptionId,
      });
      if (!evaluation) {
        throw new AppError(
          400,
          'KNOWLEDGE_QUIZ_SUBMISSION_INVALID',
          'Quiz submission contains an invalid option',
        );
      }
      return {
        quizItemId: evaluation.quizItemId,
        correct: evaluation.correct,
        feedback: evaluation.feedback,
      };
    });
    const correctCount = evaluations.filter((item) => item.correct).length;
    const passed = correctCount === evaluations.length;

    const record = passed
      ? await this.states.markUnderstood({
          userId: input.userId,
          articleId: metadata.article.id,
          articleVersionId: metadata.version.id,
          quizItemIds: expectedIds,
          now: this.now(),
        })
      : existing;
    if (!record) {
      throw new AppError(
        409,
        'KNOWLEDGE_READ_REQUIRED',
        'Knowledge reading evidence no longer exists',
      );
    }

    return {
      schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
      passed,
      correctCount,
      totalCount: evaluations.length,
      evaluations,
      learningState: this.toStateView({ metadata, record, latest: candidate }),
    };
  }
}
