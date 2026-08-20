import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from '../common.js';
import { knowledgeArticles, knowledgeArticleVersions } from './content.js';

export const knowledgePaths = pgTable(
  'knowledge_paths',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    slug: varchar('slug', { length: 120 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('knowledge_paths_slug_unique').on(table.slug),
    check(
      'knowledge_paths_slug_check',
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
  ],
);

export const knowledgePathVersions = pgTable(
  'knowledge_path_versions',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    pathId: uuid('path_id')
      .notNull()
      .references(() => knowledgePaths.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 8 }).notNull(),
    version: integer('version').notNull(),
    title: varchar('title', { length: 240 }).notNull(),
    summary: varchar('summary', { length: 800 }).notNull(),
    reviewState: varchar('review_state', { length: 24 }).notNull(),
    humanReviewed: boolean('human_reviewed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp('published_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('knowledge_path_versions_path_locale_version_unique').on(
      table.pathId,
      table.locale,
      table.version,
    ),
    index('knowledge_path_versions_published_idx').on(
      table.locale,
      table.reviewState,
      table.publishedAt,
      table.id,
    ),
    check(
      'knowledge_path_versions_locale_check',
      sql`${table.locale} in ('en', 'ru')`,
    ),
    check(
      'knowledge_path_versions_version_check',
      sql`${table.version} > 0`,
    ),
    check(
      'knowledge_path_versions_review_state_check',
      sql`${table.reviewState} in ('draft', 'review_ready', 'approved', 'rejected')`,
    ),
    check(
      'knowledge_path_versions_published_state_check',
      sql`${table.publishedAt} is null or (${table.reviewState} = 'approved' and ${table.humanReviewed} = true)`,
    ),
  ],
);

export const knowledgePathSteps = pgTable(
  'knowledge_path_steps',
  {
    pathVersionId: uuid('path_version_id')
      .notNull()
      .references(() => knowledgePathVersions.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    articleId: uuid('article_id')
      .notNull()
      .references(() => knowledgeArticles.id, { onDelete: 'restrict' }),
    articleVersionId: uuid('article_version_id')
      .notNull()
      .references(() => knowledgeArticleVersions.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_path_steps_pk',
      columns: [table.pathVersionId, table.position],
    }),
    uniqueIndex('knowledge_path_steps_version_article_version_unique').on(
      table.pathVersionId,
      table.articleVersionId,
    ),
    index('knowledge_path_steps_article_idx').on(
      table.articleId,
      table.articleVersionId,
    ),
    check(
      'knowledge_path_steps_position_check',
      sql`${table.position} between 1 and 64`,
    ),
  ],
);

export type KnowledgePathRow = typeof knowledgePaths.$inferSelect;
export type KnowledgePathVersionRow = typeof knowledgePathVersions.$inferSelect;
export type KnowledgePathStepRow = typeof knowledgePathSteps.$inferSelect;
