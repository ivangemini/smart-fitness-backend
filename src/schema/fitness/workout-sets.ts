import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import { workoutSessionExercises } from './workout-session-exercises.js';
import { workoutSessions } from './workout-sessions.js';

export const workoutSets = pgTable(
  'workout_sets',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workoutSessionId: uuid('workout_session_id')
      .notNull()
      .references(() => workoutSessions.id, { onDelete: 'cascade' }),
    workoutSessionExerciseId: uuid('workout_session_exercise_id')
      .notNull()
      .references(() => workoutSessionExercises.id, { onDelete: 'cascade' }),
    exerciseId: varchar('exercise_id', { length: 160 }).notNull(),
    exerciseName: varchar('exercise_name', { length: 200 }).notNull(),
    setOrder: integer('set_order').notNull(),
    weight: doublePrecision('weight').notNull(),
    reps: integer('reps').notNull(),
    completed: boolean('completed').notNull().default(true),
    targetRpe: doublePrecision('target_rpe'),
    actualRpe: doublePrecision('actual_rpe'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('workout_sets_user_id_idx').on(table.userId),
    index('workout_sets_session_id_idx').on(table.workoutSessionId),
    index('workout_sets_session_exercise_id_idx').on(
      table.workoutSessionExerciseId,
    ),
    index('workout_sets_exercise_id_idx').on(table.exerciseId),
    index('workout_sets_actual_rpe_idx').on(table.actualRpe),
  ],
);

export type WorkoutSetRow = typeof workoutSets.$inferSelect;
export type NewWorkoutSetRow = typeof workoutSets.$inferInsert;
