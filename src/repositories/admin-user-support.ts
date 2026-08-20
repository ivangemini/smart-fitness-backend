import { and, count, eq, isNull } from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { customExercises } from '../schema/fitness/custom-exercises.js';
import { mealTemplates } from '../schema/fitness/meal-templates.js';
import {
  nutritionLibraryItems,
} from '../schema/fitness/nutrition-library-items.js';
import { trainingPrograms } from '../schema/fitness/training-programs.js';
import { labDocuments } from '../schema/labs.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';

export type AdminUserSupportSnapshot = {
  labDocuments: number;
  socialPosts: number;
  customExercises: number;
  trainingPrograms: number;
  mealTemplates: number;
  nutritionLibraryItems: number;
};

const countValue = (value: unknown): number => Number(value ?? 0);

export const getAdminUserSupportSnapshot = async (
  db: Database,
  userId: string,
): Promise<AdminUserSupportSnapshot> => {
  const [
    labRows,
    socialRows,
    customExerciseRows,
    trainingProgramRows,
    mealTemplateRows,
    nutritionLibraryRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(labDocuments)
      .where(eq(labDocuments.userId, userId)),
    db
      .select({ value: count() })
      .from(socialWorkoutPosts)
      .where(
        and(
          eq(socialWorkoutPosts.userId, userId),
          isNull(socialWorkoutPosts.deletedAt),
        ),
      ),
    db
      .select({ value: count() })
      .from(customExercises)
      .where(
        and(
          eq(customExercises.userId, userId),
          isNull(customExercises.deletedAt),
        ),
      ),
    db
      .select({ value: count() })
      .from(trainingPrograms)
      .where(
        and(
          eq(trainingPrograms.userId, userId),
          isNull(trainingPrograms.deletedAt),
        ),
      ),
    db
      .select({ value: count() })
      .from(mealTemplates)
      .where(
        and(
          eq(mealTemplates.userId, userId),
          isNull(mealTemplates.deletedAt),
        ),
      ),
    db
      .select({ value: count() })
      .from(nutritionLibraryItems)
      .where(
        and(
          eq(nutritionLibraryItems.userId, userId),
          isNull(nutritionLibraryItems.deletedAt),
        ),
      ),
  ]);

  return {
    labDocuments: countValue(labRows[0]?.value),
    socialPosts: countValue(socialRows[0]?.value),
    customExercises: countValue(customExerciseRows[0]?.value),
    trainingPrograms: countValue(trainingProgramRows[0]?.value),
    mealTemplates: countValue(mealTemplateRows[0]?.value),
    nutritionLibraryItems: countValue(nutritionLibraryRows[0]?.value),
  };
};
