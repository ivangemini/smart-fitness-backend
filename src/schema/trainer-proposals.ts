import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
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

export const TRAINER_PROPOSAL_SCHEMA_VERSION = 1 as const;
export const TRAINER_PROPOSAL_TYPES = [
  'workout_template_metadata_patch',
] as const;
export type TrainerProposalType = (typeof TRAINER_PROPOSAL_TYPES)[number];
export type TrainerProposalStatus =
  | 'pending'
  | 'withdrawn'
  | 'applied'
  | 'rejected';

export type TrainerWorkoutTemplateMetadataSnapshot = {
  name: string;
  goal: string;
  difficulty: string;
  durationWeeks: number;
  cadencePerWeek: number;
};

export type TrainerWorkoutTemplateMetadataPatch =
  Partial<TrainerWorkoutTemplateMetadataSnapshot>;

export const trainerProposals = pgTable(
  'trainer_proposals',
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
      .default(TRAINER_PROPOSAL_SCHEMA_VERSION),
    proposalType: varchar('proposal_type', { length: 64 }).notNull(),
    status: varchar('status', { length: 24 }).notNull().default('pending'),
    targetType: varchar('target_type', { length: 64 }).notNull(),
    targetId: uuid('target_id').notNull(),
    targetRevision: bigint('target_revision', { mode: 'bigint' }).notNull(),
    beforeSnapshot: jsonb('before_snapshot')
      .$type<TrainerWorkoutTemplateMetadataSnapshot>()
      .notNull(),
    patch: jsonb('patch')
      .$type<TrainerWorkoutTemplateMetadataPatch>()
      .notNull(),
    message: text('message'),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    withdrawnAt: timestamp('withdrawn_at', {
      withTimezone: true,
      mode: 'date',
    }),
    resolvedAt: timestamp('resolved_at', {
      withTimezone: true,
      mode: 'date',
    }),
    appliedRevision: bigint('applied_revision', { mode: 'bigint' }),
    appliedSyncOperationId: uuid('applied_sync_operation_id'),
  },
  (table) => [
    uniqueIndex('trainer_proposals_relationship_trainer_idempotency_unique').on(
      table.relationshipId,
      table.trainerUserId,
      table.idempotencyKey,
    ),
    index('trainer_proposals_relationship_created_idx').on(
      table.relationshipId,
      table.createdAt,
      table.id,
    ),
    index('trainer_proposals_client_created_idx').on(
      table.clientUserId,
      table.createdAt,
    ),
    check(
      'trainer_proposals_not_self_check',
      sql`${table.trainerUserId} <> ${table.clientUserId}`,
    ),
    check(
      'trainer_proposals_schema_version_check',
      sql`${table.schemaVersion} = ${TRAINER_PROPOSAL_SCHEMA_VERSION}`,
    ),
    check(
      'trainer_proposals_type_check',
      sql`${table.proposalType} = 'workout_template_metadata_patch'`,
    ),
    check(
      'trainer_proposals_target_type_check',
      sql`${table.targetType} = 'workout_template'`,
    ),
    check(
      'trainer_proposals_status_check',
      sql`${table.status} in ('pending', 'withdrawn', 'applied', 'rejected')`,
    ),
    check(
      'trainer_proposals_target_revision_check',
      sql`${table.targetRevision} > 0`,
    ),
    check(
      'trainer_proposals_applied_revision_check',
      sql`${table.appliedRevision} is null or ${table.appliedRevision} > 0`,
    ),
    check(
      'trainer_proposals_snapshot_object_check',
      sql`jsonb_typeof(${table.beforeSnapshot}) = 'object'`,
    ),
    check(
      'trainer_proposals_patch_object_check',
      sql`jsonb_typeof(${table.patch}) = 'object'`,
    ),
    check(
      'trainer_proposals_message_length_check',
      sql`${table.message} is null or char_length(${table.message}) between 1 and 2000`,
    ),
    check(
      'trainer_proposals_lifecycle_state_check',
      sql`(${table.status} = 'pending' and ${table.withdrawnAt} is null and ${table.resolvedAt} is null and ${table.appliedRevision} is null and ${table.appliedSyncOperationId} is null) or (${table.status} = 'withdrawn' and ${table.withdrawnAt} is not null and ${table.resolvedAt} is null and ${table.appliedRevision} is null and ${table.appliedSyncOperationId} is null) or (${table.status} = 'rejected' and ${table.withdrawnAt} is null and ${table.resolvedAt} is not null and ${table.appliedRevision} is null and ${table.appliedSyncOperationId} is null) or (${table.status} = 'applied' and ${table.withdrawnAt} is null and ${table.resolvedAt} is not null and ${table.appliedRevision} is not null and ${table.appliedSyncOperationId} is not null)`,
    ),
  ],
);

export type TrainerProposalRow = typeof trainerProposals.$inferSelect;
