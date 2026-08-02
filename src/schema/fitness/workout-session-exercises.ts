import {
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from '../users.js';
import { workoutSessions } from './workout-sessions.js';

export const workoutSessionExercises = pgTable(
  'workout_session_exercises',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workoutSessionId: uuid('workout_session_id')
      .notNull()
      .references(() => workoutSessions.id, { onDelete: 'cascade' }),
    exerciseId: varchar('exercise_id', { length: 160 }).notNull(),
    exerciseName: varchar('exercise_name', { length: 200 }).notNull(),
    exerciseOrder: integer('exercise_order').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('workout_session_exercises_session_exercise_unique').on(
      table.workoutSessionId,
      table.exerciseId,
    ),
    index('workout_session_exercises_user_id_idx').on(table.userId),
    index('workout_session_exercises_session_id_idx').on(
      table.workoutSessionId,
    ),
    index('workout_session_exercises_exercise_id_idx').on(table.exerciseId),
  ],
);

export type WorkoutSessionExerciseRow =
  typeof workoutSessionExercises.$inferSelect;
export type NewWorkoutSessionExerciseRow =
  typeof workoutSessionExercises.$inferInsert;
