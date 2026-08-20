import {
  knowledgeLocaleSchema,
  type KnowledgeLearningState,
} from '../modules/knowledge/index.js';
import type { DataAccessExportKnowledgeLearningRecord } from '../repositories/data-access-export-knowledge-learning-repository.js';

export const DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION =
  2 as const;
export const DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_SURFACE_ID =
  'knowledge_learning_state_and_completion_evidence' as const;

export type DataAccessExportKnowledgeLearningProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_SURFACE_ID;
  states: readonly {
    articleId: string;
    articleVersionId: string;
    slug: string;
    locale: 'en' | 'ru';
    version: number;
    state: KnowledgeLearningState['state'];
    evidenceState: 'read' | 'understood';
    readAt: string;
    understoodAt: string | null;
    understoodQuizItemIds: readonly string[];
    contentAvailable: boolean;
    latestArticleVersionId: string | null;
    latestVersion: number | null;
    refreshReason: KnowledgeLearningState['refreshReason'];
  }[];
};

const indexCurrentStates = (
  currentStates: readonly KnowledgeLearningState[],
): ReadonlyMap<string, KnowledgeLearningState> => {
  const byArticleVersionId = new Map<string, KnowledgeLearningState>();
  for (const state of currentStates) {
    if (byArticleVersionId.has(state.articleVersionId)) {
      throw new Error(
        'Duplicate Knowledge learning state in data-access export projection',
      );
    }
    byArticleVersionId.set(state.articleVersionId, state);
  }
  return byArticleVersionId;
};

export const projectDataAccessExportKnowledgeLearning = (
  records: readonly DataAccessExportKnowledgeLearningRecord[],
  currentStates: readonly KnowledgeLearningState[],
): DataAccessExportKnowledgeLearningProjection => {
  if (records.length !== currentStates.length) {
    throw new Error(
      'Knowledge learning evidence/state mismatch in data-access export projection',
    );
  }

  const currentByArticleVersionId = indexCurrentStates(currentStates);

  return {
    schemaVersion:
      DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION,
    surfaceId: DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_SURFACE_ID,
    states: records.map((record) => {
      const locale = knowledgeLocaleSchema.parse(record.locale);
      const evidenceState = record.understoodAt ? 'understood' : 'read';
      const current = currentByArticleVersionId.get(record.articleVersionId);
      if (
        !current ||
        current.articleId !== record.articleId ||
        current.locale !== locale ||
        current.version !== record.version ||
        current.evidenceState !== evidenceState
      ) {
        throw new Error(
          'Knowledge learning identity/state mismatch in data-access export projection',
        );
      }

      return {
        articleId: record.articleId,
        articleVersionId: record.articleVersionId,
        slug: record.slug,
        locale,
        version: record.version,
        state: current.state,
        evidenceState,
        readAt: record.readAt.toISOString(),
        understoodAt: record.understoodAt?.toISOString() ?? null,
        understoodQuizItemIds: [...record.understoodQuizItemIds],
        contentAvailable: current.contentAvailable,
        latestArticleVersionId: current.latestArticleVersionId,
        latestVersion: current.latestVersion,
        refreshReason: current.refreshReason,
      };
    }),
  };
};
