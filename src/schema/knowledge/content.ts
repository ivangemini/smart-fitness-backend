import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from '../common.js';

export const knowledgeConcepts = pgTable(
  'knowledge_concepts',
  {
    id: varchar('id', { length: 80 }).primaryKey(),
    category: varchar('category', { length: 32 }).notNull(),
    editorialLabel: varchar('editorial_label', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'knowledge_concepts_id_check',
      sql`${table.id} ~ '^[a-z0-9_]+$'`,
    ),
    check(
      'knowledge_concepts_category_check',
      sql`${table.category} in ('training', 'nutrition', 'physiology', 'recovery', 'body_composition', 'labs')`,
    ),
  ],
);

export const knowledgeArticles = pgTable(
  'knowledge_articles',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    slug: varchar('slug', { length: 120 }).notNull(),
    primaryConceptId: varchar('primary_concept_id', { length: 80 })
      .notNull()
      .references(() => knowledgeConcepts.id, { onDelete: 'restrict' }),
    category: varchar('category', { length: 32 }).notNull(),
    format: varchar('format', { length: 32 }).notNull(),
    riskTier: varchar('risk_tier', { length: 16 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('knowledge_articles_slug_unique').on(table.slug),
    index('knowledge_articles_primary_concept_idx').on(
      table.primaryConceptId,
      table.id,
    ),
    check(
      'knowledge_articles_slug_check',
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      'knowledge_articles_category_check',
      sql`${table.category} in ('training', 'nutrition', 'physiology', 'recovery', 'body_composition', 'labs')`,
    ),
    check(
      'knowledge_articles_format_check',
      sql`${table.format} in ('quick_lesson', 'standard', 'deep_dive', 'practical_guide', 'reference')`,
    ),
    check(
      'knowledge_articles_risk_tier_check',
      sql`${table.riskTier} in ('tier_1', 'tier_2', 'tier_3')`,
    ),
  ],
);

export const knowledgeArticleVersions = pgTable(
  'knowledge_article_versions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    articleId: uuid('article_id')
      .notNull()
      .references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 8 }).notNull(),
    version: integer('version').notNull(),
    title: varchar('title', { length: 240 }).notNull(),
    summary: varchar('summary', { length: 800 }).notNull(),
    bodyMarkdown: text('body_markdown').notNull(),
    reviewState: varchar('review_state', { length: 24 }).notNull(),
    humanReviewed: varchar('human_reviewed', { length: 5 })
      .notNull()
      .default('false'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp('published_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('knowledge_article_versions_article_locale_version_unique').on(
      table.articleId,
      table.locale,
      table.version,
    ),
    index('knowledge_article_versions_published_idx').on(
      table.locale,
      table.reviewState,
      table.publishedAt,
      table.id,
    ),
    check(
      'knowledge_article_versions_locale_check',
      sql`${table.locale} in ('en', 'ru')`,
    ),
    check('knowledge_article_versions_version_check', sql`${table.version} > 0`),
    check(
      'knowledge_article_versions_review_state_check',
      sql`${table.reviewState} in ('draft', 'review_ready', 'approved', 'rejected')`,
    ),
    check(
      'knowledge_article_versions_human_reviewed_check',
      sql`${table.humanReviewed} in ('true', 'false')`,
    ),
    check(
      'knowledge_article_versions_published_state_check',
      sql`${table.publishedAt} is null or ${table.reviewState} = 'approved'`,
    ),
  ],
);

export const knowledgeArticleVersionConcepts = pgTable(
  'knowledge_article_version_concepts',
  {
    articleVersionId: uuid('article_version_id')
      .notNull()
      .references(() => knowledgeArticleVersions.id, { onDelete: 'cascade' }),
    conceptId: varchar('concept_id', { length: 80 })
      .notNull()
      .references(() => knowledgeConcepts.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_article_version_concepts_pk',
      columns: [table.articleVersionId, table.conceptId],
    }),
    index('knowledge_article_version_concepts_concept_idx').on(
      table.conceptId,
      table.articleVersionId,
    ),
  ],
);

export type KnowledgeConceptRow = typeof knowledgeConcepts.$inferSelect;
export type KnowledgeArticleRow = typeof knowledgeArticles.$inferSelect;
export type KnowledgeArticleVersionRow =
  typeof knowledgeArticleVersions.$inferSelect;
