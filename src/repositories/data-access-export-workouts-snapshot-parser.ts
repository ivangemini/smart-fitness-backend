import { z } from 'zod';

import { ValidationRepositoryError } from '../lib/repository-errors.js';

const boundedString = (maximum: number) =>
  z.string().trim().min(1).max(maximum);
const boundedStringArray = (maximumItems: number, maximumLength = 240) =>
  z.array(boundedString(maximumLength)).max(maximumItems);
const nonnegativeNumber = z.number().finite().nonnegative().max(1_000_000);

const workoutTemplateExerciseSchema = z
  .object({
    id: boundedString(160),
    name: boundedString(200),
    muscleGroup: boundedString(120).optional(),
    isCustom: z.boolean(),
    createdAt: z.string().datetime(),
  })
  .strict();

const workoutTemplatePrescriptionSchema = z
  .object({
    sourceSetId: boundedString(160).optional(),
    exerciseId: boundedString(160),
    exerciseName: boundedString(200),
    weight: nonnegativeNumber,
    reps: z.number().int().nonnegative().max(10_000),
    targetRpe: z.number().finite().min(0).max(10),
    adjustment: z.enum(['decrease', 'maintain', 'increase']).optional(),
    rationaleCode: boundedString(160).optional(),
  })
  .strict();

const workoutTemplateCoachMetadataSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: boundedString(160),
    sourceSessionId: boundedString(160),
    strategy: z.enum(['deload', 'maintain', 'progress']),
    confirmedAt: z.string().datetime(),
  })
  .strict();

const workoutTemplateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    duration: boundedString(120),
    exercises: z.array(workoutTemplateExerciseSchema).max(500),
    prescription: z
      .array(workoutTemplatePrescriptionSchema)
      .max(2_000)
      .optional(),
    coachMetadata: workoutTemplateCoachMetadataSchema.optional(),
    isCustom: z.boolean(),
  })
  .strict();

const weekdaySchema = z.enum([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);

const trainingProgramDaySchema = z
  .object({
    id: boundedString(160),
    weekday: weekdaySchema,
    workoutTemplateId: boundedString(160).optional(),
    workoutTemplateName: boundedString(200).optional(),
    notes: z.string().trim().max(2_000).optional(),
    restDay: z.boolean().optional(),
  })
  .strict();

const trainingProgramProgressionSchema = z
  .object({
    targetReps: z.number().int().nonnegative().max(10_000).optional(),
    targetWeight: nonnegativeNumber.optional(),
    rir: z.number().finite().min(0).max(10).optional(),
    strategy: boundedString(160).optional(),
  })
  .strict();

const trainingProgramSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    days: z.array(trainingProgramDaySchema).max(31),
    progression: trainingProgramProgressionSchema.optional(),
    isCustom: z.boolean(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    cadencePerWeek: z.number().int().nonnegative().max(14),
  })
  .strict();

const customExerciseSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    aliases: boundedStringArray(100),
    category: boundedString(160).optional(),
    primaryMuscles: boundedStringArray(100),
    secondaryMuscles: boundedStringArray(100),
    equipment: boundedStringArray(100),
    movementPattern: boundedStringArray(100),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
    exerciseType: z.enum([
      'compound',
      'isolation',
      'cardio',
      'mobility',
      'skill',
    ]),
    unilateral: z.boolean(),
    tags: boundedStringArray(100),
    instructions: boundedStringArray(200, 2_000),
    tips: boundedStringArray(200, 2_000),
    commonMistakes: boundedStringArray(200, 2_000),
    estimatedSetupTime: z
      .number()
      .finite()
      .nonnegative()
      .max(86_400)
      .optional(),
    notes: z.string().trim().max(5_000).optional(),
    source: z.enum(['user', 'imported', 'remote']),
    favorite: z.boolean(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type ParsedWorkoutTemplateSnapshot = {
  duration: string;
  exercises: readonly {
    name: string;
    muscleGroup: string | null;
    isCustom: boolean;
    createdAt: Date;
  }[];
  prescription: readonly {
    exerciseName: string;
    weight: number;
    reps: number;
    targetRpe: number;
    adjustment: 'decrease' | 'maintain' | 'increase' | null;
  }[];
  coachStrategy: 'deload' | 'maintain' | 'progress' | null;
  coachConfirmedAt: Date | null;
  isCustom: boolean;
};

export type ParsedTrainingProgramSnapshot = {
  days: readonly {
    weekday: z.infer<typeof weekdaySchema>;
    workoutTemplateName: string | null;
    notes: string | null;
    restDay: boolean;
  }[];
  progression: {
    targetReps: number | null;
    targetWeight: number | null;
    rir: number | null;
    strategy: string | null;
  } | null;
  cadencePerWeek: number;
  isCustom: boolean;
};

export type ParsedCustomExerciseSnapshot = {
  aliases: readonly string[];
  category: string | null;
  primaryMuscles: readonly string[];
  secondaryMuscles: readonly string[];
  equipment: readonly string[];
  movementPattern: readonly string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  exerciseType: 'compound' | 'isolation' | 'cardio' | 'mobility' | 'skill';
  unilateral: boolean;
  tags: readonly string[];
  instructions: readonly string[];
  tips: readonly string[];
  commonMistakes: readonly string[];
  estimatedSetupTime: number | null;
  notes: string | null;
  source: 'user' | 'imported' | 'remote';
  favorite: boolean;
};

const invalidSnapshot = (
  recordKind: 'workout_template' | 'training_program' | 'custom_exercise',
): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed workout export snapshot', {
    recordKind,
  });

export const parseWorkoutTemplateSnapshot = (
  value: unknown,
): ParsedWorkoutTemplateSnapshot => {
  const parsed = workoutTemplateSnapshotSchema.safeParse(value);
  if (!parsed.success) throw invalidSnapshot('workout_template');

  const exerciseIds = new Set<string>();
  const exercises = parsed.data.exercises.map((exercise) => {
    if (exerciseIds.has(exercise.id)) throw invalidSnapshot('workout_template');
    exerciseIds.add(exercise.id);
    return {
      name: exercise.name,
      muscleGroup: exercise.muscleGroup ?? null,
      isCustom: exercise.isCustom,
      createdAt: new Date(exercise.createdAt),
    };
  });

  const prescription = (parsed.data.prescription ?? []).map((set) => {
    if (!exerciseIds.has(set.exerciseId)) {
      throw invalidSnapshot('workout_template');
    }
    return {
      exerciseName: set.exerciseName,
      weight: set.weight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      adjustment: set.adjustment ?? null,
    };
  });

  return {
    duration: parsed.data.duration,
    exercises,
    prescription,
    coachStrategy: parsed.data.coachMetadata?.strategy ?? null,
    coachConfirmedAt: parsed.data.coachMetadata
      ? new Date(parsed.data.coachMetadata.confirmedAt)
      : null,
    isCustom: parsed.data.isCustom,
  };
};

export const parseTrainingProgramSnapshot = (
  value: unknown,
): ParsedTrainingProgramSnapshot => {
  const parsed = trainingProgramSnapshotSchema.safeParse(value);
  if (!parsed.success) throw invalidSnapshot('training_program');

  const dayIds = new Set<string>();
  const days = parsed.data.days.map((day) => {
    if (dayIds.has(day.id)) throw invalidSnapshot('training_program');
    dayIds.add(day.id);
    return {
      weekday: day.weekday,
      workoutTemplateName: day.workoutTemplateName ?? null,
      notes: day.notes ?? null,
      restDay: day.restDay === true,
    };
  });

  return {
    days,
    progression: parsed.data.progression
      ? {
          targetReps: parsed.data.progression.targetReps ?? null,
          targetWeight: parsed.data.progression.targetWeight ?? null,
          rir: parsed.data.progression.rir ?? null,
          strategy: parsed.data.progression.strategy ?? null,
        }
      : null,
    cadencePerWeek: parsed.data.cadencePerWeek,
    isCustom: parsed.data.isCustom,
  };
};

export const parseCustomExerciseSnapshot = (
  value: unknown,
): ParsedCustomExerciseSnapshot => {
  const parsed = customExerciseSnapshotSchema.safeParse(value);
  if (!parsed.success) throw invalidSnapshot('custom_exercise');

  return {
    aliases: parsed.data.aliases,
    category: parsed.data.category ?? null,
    primaryMuscles: parsed.data.primaryMuscles,
    secondaryMuscles: parsed.data.secondaryMuscles,
    equipment: parsed.data.equipment,
    movementPattern: parsed.data.movementPattern,
    difficulty: parsed.data.difficulty,
    exerciseType: parsed.data.exerciseType,
    unilateral: parsed.data.unilateral,
    tags: parsed.data.tags,
    instructions: parsed.data.instructions,
    tips: parsed.data.tips,
    commonMistakes: parsed.data.commonMistakes,
    estimatedSetupTime: parsed.data.estimatedSetupTime ?? null,
    notes: parsed.data.notes ?? null,
    source: parsed.data.source,
    favorite: parsed.data.favorite,
  };
};
