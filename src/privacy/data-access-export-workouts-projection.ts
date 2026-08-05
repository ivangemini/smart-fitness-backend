import type { DataAccessExportWorkoutRecords } from '../repositories/data-access-export-workouts-repository.js';

export const DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID =
  'workouts_programs_and_exercises' as const;

export type DataAccessExportWorkoutsProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID;
  workoutTemplates: readonly {
    name: string;
    description: string | null;
    goal: string;
    difficulty: string;
    durationWeeks: number;
    cadencePerWeek: number;
    duration: string;
    isCustom: boolean;
    exercises: readonly {
      name: string;
      muscleGroup: string | null;
      isCustom: boolean;
      createdAt: string;
    }[];
    prescription: readonly {
      exerciseName: string;
      weight: number;
      reps: number;
      targetRpe: number;
      adjustment: 'decrease' | 'maintain' | 'increase' | null;
    }[];
    coachStrategy: 'deload' | 'maintain' | 'progress' | null;
    coachConfirmedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  workoutSessions: readonly {
    startedAt: string;
    endedAt: string | null;
    durationMinutes: number | null;
    status: string;
    notes: string | null;
    exercises: readonly {
      exerciseName: string;
      exerciseOrder: number;
      sets: readonly {
        setOrder: number;
        weight: number;
        reps: number;
        completed: boolean;
        targetRpe: number | null;
        actualRpe: number | null;
        recordedAt: string;
      }[];
    }[];
    recordedAt: string;
  }[];
  trainingPrograms: readonly {
    name: string;
    description: string | null;
    goal: string;
    difficulty: string;
    durationWeeks: number;
    isActive: boolean;
    startedAt: string | null;
    endedAt: string | null;
    cadencePerWeek: number;
    isCustom: boolean;
    days: readonly {
      weekday:
        | 'monday'
        | 'tuesday'
        | 'wednesday'
        | 'thursday'
        | 'friday'
        | 'saturday'
        | 'sunday';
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
    createdAt: string;
    updatedAt: string;
  }[];
  customExercises: readonly {
    name: string;
    muscleGroup: string | null;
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
    createdAt: string;
    updatedAt: string;
  }[];
};

export const projectDataAccessExportWorkouts = (
  records: DataAccessExportWorkoutRecords,
): DataAccessExportWorkoutsProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID,
  workoutTemplates: records.workoutTemplates.map((template) => ({
    name: template.name,
    description: template.description,
    goal: template.goal,
    difficulty: template.difficulty,
    durationWeeks: template.durationWeeks,
    cadencePerWeek: template.cadencePerWeek,
    duration: template.snapshot.duration,
    isCustom: template.snapshot.isCustom,
    exercises: template.snapshot.exercises.map((exercise) => ({
      name: exercise.name,
      muscleGroup: exercise.muscleGroup,
      isCustom: exercise.isCustom,
      createdAt: exercise.createdAt.toISOString(),
    })),
    prescription: template.snapshot.prescription.map((set) => ({
      exerciseName: set.exerciseName,
      weight: set.weight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      adjustment: set.adjustment,
    })),
    coachStrategy: template.snapshot.coachStrategy,
    coachConfirmedAt: template.snapshot.coachConfirmedAt?.toISOString() ?? null,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  })),
  workoutSessions: records.workoutSessions.map((session) => ({
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    durationMinutes: session.durationMinutes,
    status: session.status,
    notes: session.notes,
    exercises: session.exercises.map((exercise) => ({
      exerciseName: exercise.exerciseName,
      exerciseOrder: exercise.exerciseOrder,
      sets: exercise.sets.map((set) => ({
        setOrder: set.setOrder,
        weight: set.weight,
        reps: set.reps,
        completed: set.completed,
        targetRpe: set.targetRpe,
        actualRpe: set.actualRpe,
        recordedAt: set.createdAt.toISOString(),
      })),
    })),
    recordedAt: session.createdAt.toISOString(),
  })),
  trainingPrograms: records.trainingPrograms.map((program) => ({
    name: program.name,
    description: program.description,
    goal: program.goal,
    difficulty: program.difficulty,
    durationWeeks: program.durationWeeks,
    isActive: program.isActive,
    startedAt: program.startedAt?.toISOString() ?? null,
    endedAt: program.endedAt?.toISOString() ?? null,
    cadencePerWeek: program.snapshot.cadencePerWeek,
    isCustom: program.snapshot.isCustom,
    days: program.snapshot.days,
    progression: program.snapshot.progression,
    createdAt: program.createdAt.toISOString(),
    updatedAt: program.updatedAt.toISOString(),
  })),
  customExercises: records.customExercises.map((exercise) => ({
    name: exercise.name,
    muscleGroup: exercise.muscleGroup,
    aliases: exercise.snapshot.aliases,
    category: exercise.snapshot.category,
    primaryMuscles: exercise.snapshot.primaryMuscles,
    secondaryMuscles: exercise.snapshot.secondaryMuscles,
    equipment: exercise.snapshot.equipment,
    movementPattern: exercise.snapshot.movementPattern,
    difficulty: exercise.snapshot.difficulty,
    exerciseType: exercise.snapshot.exerciseType,
    unilateral: exercise.snapshot.unilateral,
    tags: exercise.snapshot.tags,
    instructions: exercise.snapshot.instructions,
    tips: exercise.snapshot.tips,
    commonMistakes: exercise.snapshot.commonMistakes,
    estimatedSetupTime: exercise.snapshot.estimatedSetupTime,
    notes: exercise.snapshot.notes,
    source: exercise.snapshot.source,
    favorite: exercise.snapshot.favorite,
    createdAt: exercise.createdAt.toISOString(),
    updatedAt: exercise.updatedAt.toISOString(),
  })),
});
