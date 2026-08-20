import { knowledgeLocaleSchema } from '../modules/knowledge/index.js';
import type { DataAccessExportKnowledgeLearningRecord } from '../repositories/data-access-export-knowledge-learning-repository.js';

export const DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION =
  1 as const;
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
    evidenceState: 'read' | 'understood';
    readAt: string;
    understoodAt: string | null;
    understoodQuizItemIds: readonly string[];
  }[];
};

export const projectDataAccessExportKnowledgeLearning = (
  records: readonly DataAccessExportKnowledgeLearningRecord[],
): DataAccessExportKnowledgeLearningProjection => ({
  schemaVersion:
    DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_SURFACE_ID,
  states: records.map((record) => ({
    articleId: record.articleId,
    articleVersionId: record.articleVersionId,
    slug: record.slug,
    locale: knowledgeLocaleSchema.parse(record.locale),
    version: record.version,
    evidenceState: record.understoodAt ? 'understood' : 'read',
    readAt: record.readAt.toISOString(),
    understoodAt: record.understoodAt?.toISOString() ?? null,
    understoodQuizItemIds: [...record.understoodQuizItemIds],
  })),
});
