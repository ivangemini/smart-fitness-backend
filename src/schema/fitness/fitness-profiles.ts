import {
  date,
  index,
  numeric,
  pgTable,
  smallint,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createSyncColumns, createSyncIndexes } from '../common.js';
import { users } from '../users.js';

export const fitnessProfiles = pgTable(
  'fitness_profiles',
  {
    ...createSyncColumns(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    dateOfBirth: date('date_of_birth', { mode: 'date' }),
    calculationSex: varchar('calculation_sex', { length: 16 }),
    heightCm: numeric('height_cm', { precision: 6, scale: 2, mode: 'number' }),
    goal: varchar('goal', { length: 32 }),
    activityLevel: varchar('activity_level', { length: 32 }),
    trainingExperience: varchar('training_experience', { length: 32 }),
    trainingDaysPerWeek: smallint('training_days_per_week'),
    targetWeightKg: numeric('target_weight_kg', {
      precision: 7,
      scale: 3,
      mode: 'number',
    }),
    targetWeeklyWeightChangeKg: numeric('target_weekly_weight_change_kg', {
      precision: 6,
      scale: 3,
      mode: 'number',
    }),
    activeTrainingProgramId: uuid('active_training_program_id'),
  },
  (table) => [
    uniqueIndex('fitness_profiles_user_id_unique').on(table.userId),
    index('fitness_profiles_goal_idx').on(table.goal),
    ...createSyncIndexes('fitness_profiles', table),
  ],
);

export type FitnessProfileRow = typeof fitnessProfiles.$inferSelect;
export type NewFitnessProfileRow = typeof fitnessProfiles.$inferInsert;
