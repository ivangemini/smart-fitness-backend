import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from '../common.js';
import { knowledgeArticleVersions, knowledgeConcepts } from './content.js';

export type KnowledgeQuizOptionRecord = {
  id: string;
  label: string;
  feedback: string;
};

export const knowledgeSources = pgTable(
  'knowledge_sources',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    sourceType: varchar('source_type', { length: 40 }).notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    publisher: varchar('publisher', { length: 240 }).notNull(),
    sourcePublishedAt: timestamp('source_published_at', {
      withTimezone: true,
      mode: 'date',
    }),
    url: varchar('url', { length: 2000 }),
    doi: varchar('doi', { length: 200 }),
    allowlisted: boolean('allowlisted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('knowledge_sources_doi_unique').on(table.doi),
    index('knowledge_sources_allowlisted_type_idx').on(
      table.allowlisted,
      table.sourceType,
      table.id,
    ),
    check(
      'knowledge_sources_type_check',
      sql`${table.sourceType} in ('systematic_review', 'meta_analysis', 'position_statement', 'guideline', 'randomized_trial', 'observational_study', 'narrative_review', 'other')`,
    ),
    check(
      'knowledge_sources_locator_check',
      sql`${table.url} is not null or ${table.doi} is not null`,
    ),
  ],
);

export const knowledgeClaims = pgTable(
  'knowledge_claims',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    articleVersionId: uuid('article_version_id')
      .notNull()
      .references(() => knowledgeArticleVersions.id, { onDelete: 'cascade' }),
    text: varchar('text', { length: 1200 }).notNull(),
    evidenceStrength: varchar('evidence_strength', { length: 16 }).notNull(),
    reviewState: varchar('review_state', { length: 24 }).notNull(),
    humanReviewed: boolean('human_reviewed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('knowledge_claims_article_version_idx').on(
      table.articleVersionId,
      table.id,
    ),
    check(
      'knowledge_claims_evidence_strength_check',
      sql`${table.evidenceStrength} in ('limited', 'moderate', 'strong')`,
    ),
    check(
      'knowledge_claims_review_state_check',
      sql`${table.reviewState} in ('draft', 'review_ready', 'approved', 'rejected')`,
    ),
  ],
);

export const knowledgeClaimSources = pgTable(
  'knowledge_claim_sources',
  {
    claimId: uuid('claim_id')
      .notNull()
      .references(() => knowledgeClaims.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_claim_sources_pk',
      columns: [table.claimId, table.sourceId],
    }),
    index('knowledge_claim_sources_source_idx').on(
      table.sourceId,
      table.claimId,
    ),
  ],
);

export const knowledgeQuizItems = pgTable(
  'knowledge_quiz_items',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    articleVersionId: uuid('article_version_id')
      .notNull()
      .references(() => knowledgeArticleVersions.id, { onDelete: 'cascade' }),
    questionType: varchar('question_type', { length: 24 }).notNull(),
    question: varchar('question', { length: 1000 }).notNull(),
    options: jsonb('options').$type<KnowledgeQuizOptionRecord[]>().notNull(),
    correctOptionId: varchar('correct_option_id', { length: 16 }).notNull(),
    reviewState: varchar('review_state', { length: 24 }).notNull(),
    humanReviewed: boolean('human_reviewed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('knowledge_quiz_items_article_version_idx').on(
      table.articleVersionId,
      table.id,
    ),
    check(
      'knowledge_quiz_items_question_type_check',
      sql`${table.questionType} in ('recall', 'understanding', 'application', 'misconception')`,
    ),
    check(
      'knowledge_quiz_items_review_state_check',
      sql`${table.reviewState} in ('draft', 'review_ready', 'approved', 'rejected')`,
    ),
    check(
      'knowledge_quiz_items_options_shape_check',
      sql`jsonb_typeof(${table.options}) = 'array' and jsonb_array_length(${table.options}) = 4`,
    ),
  ],
);

export const knowledgeQuizItemClaims = pgTable(
  'knowledge_quiz_item_claims',
  {
    quizItemId: uuid('quiz_item_id')
      .notNull()
      .references(() => knowledgeQuizItems.id, { onDelete: 'cascade' }),
    claimId: uuid('claim_id')
      .notNull()
      .references(() => knowledgeClaims.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_quiz_item_claims_pk',
      columns: [table.quizItemId, table.claimId],
    }),
    index('knowledge_quiz_item_claims_claim_idx').on(
      table.claimId,
      table.quizItemId,
    ),
  ],
);

export const knowledgeQuizItemConcepts = pgTable(
  'knowledge_quiz_item_concepts',
  {
    quizItemId: uuid('quiz_item_id')
      .notNull()
      .references(() => knowledgeQuizItems.id, { onDelete: 'cascade' }),
    conceptId: varchar('concept_id', { length: 80 })
      .notNull()
      .references(() => knowledgeConcepts.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_quiz_item_concepts_pk',
      columns: [table.quizItemId, table.conceptId],
    }),
    index('knowledge_quiz_item_concepts_concept_idx').on(
      table.conceptId,
      table.quizItemId,
    ),
  ],
);

export type KnowledgeSourceRow = typeof knowledgeSources.$inferSelect;
export type KnowledgeClaimRow = typeof knowledgeClaims.$inferSelect;
export type KnowledgeQuizItemRow = typeof knowledgeQuizItems.$inferSelect;
