import { z } from 'zod';

import { ValidationRepositoryError } from '../lib/repository-errors.js';

const boundedText = (maximum: number) => z.string().trim().min(1).max(maximum);
const optionalMetric = z
  .number()
  .finite()
  .nonnegative()
  .max(1_000_000)
  .optional();

const socialWorkoutSetSchema = z
  .object({
    weight: optionalMetric,
    reps: z.number().int().nonnegative().max(10_000).optional(),
    rpe: z.number().finite().min(0).max(10).optional(),
  })
  .strict();

const socialWorkoutExerciseSchema = z
  .object({
    name: boundedText(200),
    sets: z.array(socialWorkoutSetSchema).max(500).optional(),
  })
  .strict();

const socialWorkoutSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    title: boundedText(240).optional(),
    durationMinutes: z.number().int().nonnegative().max(100_000).optional(),
    exercises: z.array(socialWorkoutExerciseSchema).max(500).optional(),
    totalVolume: optionalMetric,
  })
  .strict();

export type ParsedSocialWorkoutSnapshot = {
  title: string | null;
  durationMinutes: number | null;
  exercises: readonly {
    name: string;
    sets: readonly {
      weight: number | null;
      reps: number | null;
      rpe: number | null;
    }[];
  }[];
  totalVolume: number | null;
};

const invalidSnapshot = (): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed social workout export snapshot', {
    recordKind: 'social_workout_post',
  });

export const parseSocialWorkoutSnapshot = (
  value: unknown,
): ParsedSocialWorkoutSnapshot => {
  const parsed = socialWorkoutSnapshotSchema.safeParse(value);
  if (!parsed.success) throw invalidSnapshot();

  return {
    title: parsed.data.title ?? null,
    durationMinutes: parsed.data.durationMinutes ?? null,
    exercises: (parsed.data.exercises ?? []).map((exercise) => ({
      name: exercise.name,
      sets: (exercise.sets ?? []).map((set) => ({
        weight: set.weight ?? null,
        reps: set.reps ?? null,
        rpe: set.rpe ?? null,
      })),
    })),
    totalVolume: parsed.data.totalVolume ?? null,
  };
};
