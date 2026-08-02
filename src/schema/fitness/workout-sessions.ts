import {
  pgTable,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import { workoutTemplates } from './workout-templates.js';
import {
  createSyncColumns,
  createSyncIndexes,
  createUserIndex,
} from '../common.js';

export const workoutSessions = pgTable(
  'workout_sessions',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workoutTemplateId: uuid('workout_template_id').references(
      () => workoutTemplates.id,
      {
        onDelete: 'set null',
      },
    ),
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }),
    durationMinutes: integer('duration_minutes'),
    status: varchar('status', { length: 32 }).notNull(),
    notes: text('notes'),
    sessionData: jsonb('session_data').$type<Record<string, unknown>>(),
  },
  (table) => [
    createUserIndex('workout_sessions', table),
    index('workout_sessions_template_id_idx').on(table.workoutTemplateId),
    index('workout_sessions_started_at_idx').on(table.startedAt),
    ...createSyncIndexes('workout_sessions', table),
  ],
);

export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type NewWorkoutSessionRow = typeof workoutSessions.$inferInsert;
