import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import { knowledgeArticles, knowledgeArticleVersions } from './content.js';

export const knowledgeLearningStates = pgTable(
  'knowledge_learning_states',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    articleId: uuid('article_id')
      .notNull()
      .references(() => knowledgeArticles.id, { onDelete: 'restrict' }),
    articleVersionId: uuid('article_version_id')
      .notNull()
      .references(() => knowledgeArticleVersions.id, { onDelete: 'restrict' }),
    readAt: timestamp('read_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    understoodAt: timestamp('understood_at', {
      withTimezone: true,
      mode: 'date',
    }),
    understoodQuizItemIds: jsonb('understood_quiz_item_ids')
      .$type<string[]>()
      .notNull()
      .default([]),
    revision: integer('revision').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'knowledge_learning_states_pk',
      columns: [table.userId, table.articleVersionId],
    }),
    index('knowledge_learning_states_user_article_updated_idx').on(
      table.userId,
      table.articleId,
      table.updatedAt,
    ),
    check(
      'knowledge_learning_states_revision_check',
      sql`${table.revision} > 0`,
    ),
    check(
      'knowledge_learning_states_quiz_ids_shape_check',
      sql`jsonb_typeof(${table.understoodQuizItemIds}) = 'array'`,
    ),
    check(
      'knowledge_learning_states_understood_evidence_check',
      sql`(${table.understoodAt} is null and jsonb_array_length(${table.understoodQuizItemIds}) = 0) or (${table.understoodAt} is not null and jsonb_array_length(${table.understoodQuizItemIds}) > 0)`,
    ),
    check(
      'knowledge_learning_states_timeline_check',
      sql`${table.understoodAt} is null or ${table.readAt} <= ${table.understoodAt}`,
    ),
  ],
);

export type KnowledgeLearningStateRow =
  typeof knowledgeLearningStates.$inferSelect;
