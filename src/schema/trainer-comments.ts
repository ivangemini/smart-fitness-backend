import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { trainerRelationships } from './trainer-collaboration.js';
import { users } from './users.js';

export const TRAINER_COMMENT_SCHEMA_VERSION = 1 as const;

export const trainerComments = pgTable(
  'trainer_comments',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    relationshipId: uuid('relationship_id')
      .notNull()
      .references(() => trainerRelationships.id, { onDelete: 'cascade' }),
    trainerUserId: uuid('trainer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientUserId: uuid('client_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    schemaVersion: integer('schema_version')
      .notNull()
      .default(TRAINER_COMMENT_SCHEMA_VERSION),
    body: text('body').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('trainer_comments_relationship_trainer_idempotency_unique').on(
      table.relationshipId,
      table.trainerUserId,
      table.idempotencyKey,
    ),
    index('trainer_comments_relationship_created_idx').on(
      table.relationshipId,
      table.createdAt,
      table.id,
    ),
    index('trainer_comments_client_created_idx').on(
      table.clientUserId,
      table.createdAt,
    ),
    check(
      'trainer_comments_not_self_check',
      sql`${table.trainerUserId} <> ${table.clientUserId}`,
    ),
    check(
      'trainer_comments_schema_version_check',
      sql`${table.schemaVersion} = ${TRAINER_COMMENT_SCHEMA_VERSION}`,
    ),
    check(
      'trainer_comments_body_length_check',
      sql`char_length(${table.body}) between 1 and 2000`,
    ),
  ],
);

export type TrainerCommentRow = typeof trainerComments.$inferSelect;
