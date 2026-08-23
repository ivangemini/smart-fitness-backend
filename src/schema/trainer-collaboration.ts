import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from './common.js';
import { users } from './users.js';

export const trainerRelationships = pgTable(
  'trainer_relationships',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    clientUserId: uuid('client_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trainerUserId: uuid('trainer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 16 }).notNull().default('invited'),
    scopes: text('scopes').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('trainer_relationships_client_idx').on(
      table.clientUserId,
      table.createdAt,
    ),
    index('trainer_relationships_trainer_idx').on(
      table.trainerUserId,
      table.createdAt,
    ),
    uniqueIndex('trainer_relationships_open_pair_unique')
      .on(table.clientUserId, table.trainerUserId)
      .where(sql`${table.status} in ('invited', 'active')`),
    check(
      'trainer_relationships_not_self_check',
      sql`${table.clientUserId} <> ${table.trainerUserId}`,
    ),
    check(
      'trainer_relationships_status_check',
      sql`${table.status} in ('invited', 'active', 'revoked')`,
    ),
    check(
      'trainer_relationships_scopes_check',
      sql`cardinality(${table.scopes}) > 0 and ${table.scopes} <@ array['workout_history_summary','workout_templates','training_programs','progress_summary','recovery_summary']::text[]`,
    ),
    check(
      'trainer_relationships_lifecycle_check',
      sql`(${table.status} = 'invited' and ${table.acceptedAt} is null and ${table.revokedAt} is null) or (${table.status} = 'active' and ${table.acceptedAt} is not null and ${table.revokedAt} is null) or (${table.status} = 'revoked' and ${table.revokedAt} is not null)`,
    ),
  ],
);

export const trainerRelationshipEvents = pgTable(
  'trainer_relationship_events',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    relationshipId: uuid('relationship_id')
      .notNull()
      .references(() => trainerRelationships.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    eventType: varchar('event_type', { length: 32 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('trainer_relationship_events_relationship_idx').on(
      table.relationshipId,
      table.createdAt,
    ),
    check(
      'trainer_relationship_events_type_check',
      sql`${table.eventType} in ('invitation_created', 'invitation_accepted', 'relationship_revoked')`,
    ),
  ],
);

export type TrainerRelationshipRow = typeof trainerRelationships.$inferSelect;
export type TrainerRelationshipEventRow =
  typeof trainerRelationshipEvents.$inferSelect;
