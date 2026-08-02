import {
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createUuid } from '../common.js';
import { users } from '../users.js';
import {
  coachRuns,
  type CoachRunError,
  type CoachRunStatus,
} from './coach-runs.js';

export const coachAgentRuns = pgTable(
  'coach_agent_runs',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    coachRunId: uuid('coach_run_id')
      .notNull()
      .references(() => coachRuns.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    agentName: varchar('agent_name', { length: 96 }).notNull(),
    status: varchar('status', { length: 32 }).$type<CoachRunStatus>().notNull(),
    policyVersion: varchar('policy_version', { length: 96 }),
    inputSnapshot: jsonb('input_snapshot')
      .$type<Record<string, unknown>>()
      .notNull(),
    output: jsonb('output').$type<Record<string, unknown>>(),
    error: jsonb('error').$type<CoachRunError>(),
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
    uniqueIndex('coach_agent_runs_run_sequence_unique').on(
      table.coachRunId,
      table.sequence,
    ),
    index('coach_agent_runs_user_id_idx').on(table.userId),
    index('coach_agent_runs_run_id_idx').on(table.coachRunId),
    index('coach_agent_runs_status_idx').on(table.status),
  ],
);

export type CoachAgentRunRow = typeof coachAgentRuns.$inferSelect;
export type NewCoachAgentRunRow = typeof coachAgentRuns.$inferInsert;
