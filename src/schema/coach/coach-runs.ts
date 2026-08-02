import {
  index,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from '../common.js';
import { users } from '../users.js';

export type CoachRunStatus =
  'queued' | 'running' | 'completed' | 'rejected' | 'failed';
export type CoachDomain =
  'strength' | 'nutrition' | 'safety_recovery' | 'combined';
export type CoachRequestType =
  | 'session_review'
  | 'next_workout_proposal'
  | 'strength_strategy_proposal'
  | 'nutrition_review'
  | 'nutrition_target_proposal'
  | 'nutrition_strategy_proposal'
  | 'safety_recovery_review'
  | 'combined_review'
  | 'combined_proposal_review';

export type CoachRunError = {
  code: string;
  message: string;
  details?: unknown;
};

export const coachRuns = pgTable(
  'coach_runs',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    domain: varchar('domain', { length: 32 }).$type<CoachDomain>().notNull(),
    requestType: varchar('request_type', { length: 64 })
      .$type<CoachRequestType>()
      .notNull(),
    status: varchar('status', { length: 32 }).$type<CoachRunStatus>().notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 200 }),
    requestData: jsonb('request_data')
      .$type<Record<string, unknown>>()
      .notNull(),
    contextSnapshot: jsonb('context_snapshot').$type<Record<string, unknown>>(),
    result: jsonb('result').$type<Record<string, unknown>>(),
    error: jsonb('error').$type<CoachRunError>(),
    policyVersions: jsonb('policy_versions')
      .$type<Record<string, string>>()
      .notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('coach_runs_user_id_idx').on(table.userId),
    index('coach_runs_status_idx').on(table.status),
    index('coach_runs_created_at_idx').on(table.createdAt),
    uniqueIndex('coach_runs_user_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
  ],
);

export type CoachRunRow = typeof coachRuns.$inferSelect;
export type NewCoachRunRow = typeof coachRuns.$inferInsert;
