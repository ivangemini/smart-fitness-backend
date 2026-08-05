import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { customExercises } from '../schema/fitness/custom-exercises.js';
import { trainingPrograms } from '../schema/fitness/training-programs.js';
import { workoutSessionExercises } from '../schema/fitness/workout-session-exercises.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { workoutSets } from '../schema/fitness/workout-sets.js';
import { workoutTemplates } from '../schema/fitness/workout-templates.js';
import { users } from '../schema/users.js';
import {
  parseCustomExerciseSnapshot,
  parseTrainingProgramSnapshot,
  parseWorkoutTemplateSnapshot,
  type ParsedCustomExerciseSnapshot,
  type ParsedTrainingProgramSnapshot,
  type ParsedWorkoutTemplateSnapshot,
} from './data-access-export-workouts-snapshot-parser.js';

export const DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS = 1_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS = 20_000 as const;
export const DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES = 500 as const;

export type DataAccessExportWorkoutTemplateRecord = {
  name: string;
  description: string | null;
  goal: string;
  difficulty: string;
  durationWeeks: number;
  cadencePerWeek: number;
  snapshot: ParsedWorkoutTemplateSnapshot;
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportWorkoutSetRecord = {
  setOrder: number;
  weight: number;
  reps: number;
  completed: boolean;
  targetRpe: number | null;
  actualRpe: number | null;
  createdAt: Date;
};

export type DataAccessExportWorkoutExerciseRecord = {
  exerciseName: string;
  exerciseOrder: number;
  sets: readonly DataAccessExportWorkoutSetRecord[];
};

export type DataAccessExportWorkoutSessionRecord = {
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number | null;
  status: string;
  notes: string | null;
  exercises: readonly DataAccessExportWorkoutExerciseRecord[];
  createdAt: Date;
};

export type DataAccessExportTrainingProgramRecord = {
  name: string;
  description: string | null;
  goal: string;
  difficulty: string;
  durationWeeks: number;
  isActive: boolean;
  startedAt: Date | null;
  endedAt: Date | null;
  snapshot: ParsedTrainingProgramSnapshot;
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportCustomExerciseRecord = {
  name: string;
  muscleGroup: string | null;
  snapshot: ParsedCustomExerciseSnapshot;
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportWorkoutRecords = {
  workoutTemplates: readonly DataAccessExportWorkoutTemplateRecord[];
  workoutSessions: readonly DataAccessExportWorkoutSessionRecord[];
  trainingPrograms: readonly DataAccessExportTrainingProgramRecord[];
  customExercises: readonly DataAccessExportCustomExerciseRecord[];
};

const assertBound = (actual: number, maximum: number, field: string): void => {
  if (actual <= maximum) return;
  throw new ValidationRepositoryError(
    'Data export workout record limit exceeded',
    {
      [field]: maximum,
    },
  );
};

const invalidNormalizedWorkout = (): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed normalized workout export data', {
    recordKind: 'workout_session',
  });

const assertFiniteRange = (
  value: number | null,
  minimum: number,
  maximum: number,
): void => {
  if (value === null) return;
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw invalidNormalizedWorkout();
  }
};

export class DataAccessExportWorkoutsRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportWorkoutRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );

          const [owner] = await transaction
            .select({ activeOwner: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const templateRows = await transaction
            .select({
              name: workoutTemplates.name,
              description: workoutTemplates.description,
              goal: workoutTemplates.goal,
              difficulty: workoutTemplates.difficulty,
              durationWeeks: workoutTemplates.durationWeeks,
              cadencePerWeek: workoutTemplates.cadencePerWeek,
              templateData: workoutTemplates.templateData,
              createdAt: workoutTemplates.createdAt,
              updatedAt: workoutTemplates.updatedAt,
            })
            .from(workoutTemplates)
            .where(
              and(
                eq(workoutTemplates.userId, ownerUserId),
                isNull(workoutTemplates.deletedAt),
              ),
            )
            .orderBy(
              asc(workoutTemplates.createdAt),
              asc(workoutTemplates.name),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES + 1);
          assertBound(
            templateRows.length,
            DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES,
            'maxWorkoutTemplates',
          );
          const safeTemplates = templateRows.map(
            ({ templateData, ...row }) => ({
              ...row,
              snapshot: parseWorkoutTemplateSnapshot(templateData),
            }),
          );

          const sessionRows = await transaction
            .select({
              id: workoutSessions.id,
              startedAt: workoutSessions.startedAt,
              endedAt: workoutSessions.endedAt,
              durationMinutes: workoutSessions.durationMinutes,
              status: workoutSessions.status,
              notes: workoutSessions.notes,
              createdAt: workoutSessions.createdAt,
            })
            .from(workoutSessions)
            .where(
              and(
                eq(workoutSessions.userId, ownerUserId),
                isNull(workoutSessions.deletedAt),
              ),
            )
            .orderBy(
              asc(workoutSessions.startedAt),
              asc(workoutSessions.createdAt),
              asc(workoutSessions.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS + 1);
          assertBound(
            sessionRows.length,
            DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS,
            'maxWorkoutSessions',
          );

          const sessionIds = sessionRows.map((session) => session.id);
          const exerciseRows =
            sessionIds.length === 0
              ? []
              : await transaction
                  .select({
                    id: workoutSessionExercises.id,
                    workoutSessionId: workoutSessionExercises.workoutSessionId,
                    exerciseId: workoutSessionExercises.exerciseId,
                    exerciseName: workoutSessionExercises.exerciseName,
                    exerciseOrder: workoutSessionExercises.exerciseOrder,
                    createdAt: workoutSessionExercises.createdAt,
                  })
                  .from(workoutSessionExercises)
                  .where(
                    and(
                      eq(workoutSessionExercises.userId, ownerUserId),
                      inArray(
                        workoutSessionExercises.workoutSessionId,
                        sessionIds,
                      ),
                    ),
                  )
                  .orderBy(
                    asc(workoutSessionExercises.workoutSessionId),
                    asc(workoutSessionExercises.exerciseOrder),
                    asc(workoutSessionExercises.createdAt),
                    asc(workoutSessionExercises.id),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES + 1);
          assertBound(
            exerciseRows.length,
            DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES,
            'maxSessionExercises',
          );

          const setRows =
            sessionIds.length === 0
              ? []
              : await transaction
                  .select({
                    id: workoutSets.id,
                    workoutSessionId: workoutSets.workoutSessionId,
                    workoutSessionExerciseId:
                      workoutSets.workoutSessionExerciseId,
                    exerciseId: workoutSets.exerciseId,
                    exerciseName: workoutSets.exerciseName,
                    setOrder: workoutSets.setOrder,
                    weight: workoutSets.weight,
                    reps: workoutSets.reps,
                    completed: workoutSets.completed,
                    targetRpe: workoutSets.targetRpe,
                    actualRpe: workoutSets.actualRpe,
                    createdAt: workoutSets.createdAt,
                  })
                  .from(workoutSets)
                  .where(
                    and(
                      eq(workoutSets.userId, ownerUserId),
                      inArray(workoutSets.workoutSessionId, sessionIds),
                    ),
                  )
                  .orderBy(
                    asc(workoutSets.workoutSessionId),
                    asc(workoutSets.workoutSessionExerciseId),
                    asc(workoutSets.setOrder),
                    asc(workoutSets.createdAt),
                    asc(workoutSets.id),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS + 1);
          assertBound(
            setRows.length,
            DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS,
            'maxWorkoutSets',
          );

          const sessionIdSet = new Set(sessionIds);
          const exerciseById = new Map(
            exerciseRows.map((exercise) => [exercise.id, exercise]),
          );
          const exerciseOrderKeys = new Set<string>();
          const setsByExerciseId = new Map<
            string,
            DataAccessExportWorkoutSetRecord[]
          >();

          for (const exercise of exerciseRows) {
            if (
              !sessionIdSet.has(exercise.workoutSessionId) ||
              exercise.exerciseName.trim().length === 0 ||
              !Number.isInteger(exercise.exerciseOrder) ||
              exercise.exerciseOrder < 0
            ) {
              throw invalidNormalizedWorkout();
            }
            const orderKey = `${exercise.workoutSessionId}:${exercise.exerciseOrder}`;
            if (exerciseOrderKeys.has(orderKey))
              throw invalidNormalizedWorkout();
            exerciseOrderKeys.add(orderKey);
          }

          const setOrderKeys = new Set<string>();
          for (const set of setRows) {
            const exercise = exerciseById.get(set.workoutSessionExerciseId);
            if (
              !exercise ||
              exercise.workoutSessionId !== set.workoutSessionId ||
              exercise.exerciseId !== set.exerciseId ||
              exercise.exerciseName !== set.exerciseName ||
              !Number.isInteger(set.setOrder) ||
              set.setOrder < 0 ||
              !Number.isInteger(set.reps) ||
              set.reps < 0
            ) {
              throw invalidNormalizedWorkout();
            }
            assertFiniteRange(set.weight, 0, 1_000_000);
            assertFiniteRange(set.targetRpe, 0, 10);
            assertFiniteRange(set.actualRpe, 0, 10);
            const orderKey = `${set.workoutSessionExerciseId}:${set.setOrder}`;
            if (setOrderKeys.has(orderKey)) throw invalidNormalizedWorkout();
            setOrderKeys.add(orderKey);
            const safeSet: DataAccessExportWorkoutSetRecord = {
              setOrder: set.setOrder,
              weight: set.weight,
              reps: set.reps,
              completed: set.completed,
              targetRpe: set.targetRpe,
              actualRpe: set.actualRpe,
              createdAt: set.createdAt,
            };
            const current = setsByExerciseId.get(set.workoutSessionExerciseId);
            if (current) current.push(safeSet);
            else setsByExerciseId.set(set.workoutSessionExerciseId, [safeSet]);
          }

          const exercisesBySessionId = new Map<
            string,
            DataAccessExportWorkoutExerciseRecord[]
          >();
          for (const exercise of exerciseRows) {
            const safeExercise: DataAccessExportWorkoutExerciseRecord = {
              exerciseName: exercise.exerciseName,
              exerciseOrder: exercise.exerciseOrder,
              sets: setsByExerciseId.get(exercise.id) ?? [],
            };
            const current = exercisesBySessionId.get(exercise.workoutSessionId);
            if (current) current.push(safeExercise);
            else
              exercisesBySessionId.set(exercise.workoutSessionId, [
                safeExercise,
              ]);
          }

          const safeSessions = sessionRows.map(({ id, ...session }) => {
            if (
              session.status.trim().length === 0 ||
              (session.durationMinutes !== null &&
                (!Number.isInteger(session.durationMinutes) ||
                  session.durationMinutes < 0))
            ) {
              throw invalidNormalizedWorkout();
            }
            return {
              ...session,
              exercises: exercisesBySessionId.get(id) ?? [],
            };
          });

          const programRows = await transaction
            .select({
              name: trainingPrograms.name,
              description: trainingPrograms.description,
              goal: trainingPrograms.goal,
              difficulty: trainingPrograms.difficulty,
              durationWeeks: trainingPrograms.durationWeeks,
              isActive: trainingPrograms.isActive,
              startedAt: trainingPrograms.startedAt,
              endedAt: trainingPrograms.endedAt,
              programData: trainingPrograms.programData,
              createdAt: trainingPrograms.createdAt,
              updatedAt: trainingPrograms.updatedAt,
            })
            .from(trainingPrograms)
            .where(
              and(
                eq(trainingPrograms.userId, ownerUserId),
                isNull(trainingPrograms.deletedAt),
              ),
            )
            .orderBy(
              asc(trainingPrograms.createdAt),
              asc(trainingPrograms.name),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS + 1);
          assertBound(
            programRows.length,
            DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS,
            'maxTrainingPrograms',
          );
          const safePrograms = programRows.map(({ programData, ...row }) => ({
            ...row,
            snapshot: parseTrainingProgramSnapshot(programData),
          }));

          const customExerciseRows = await transaction
            .select({
              name: customExercises.name,
              muscleGroup: customExercises.muscleGroup,
              isCustom: customExercises.isCustom,
              exerciseData: customExercises.exerciseData,
              createdAt: customExercises.createdAt,
              updatedAt: customExercises.updatedAt,
            })
            .from(customExercises)
            .where(
              and(
                eq(customExercises.userId, ownerUserId),
                isNull(customExercises.deletedAt),
              ),
            )
            .orderBy(asc(customExercises.createdAt), asc(customExercises.name))
            .limit(DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES + 1);
          assertBound(
            customExerciseRows.length,
            DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES,
            'maxCustomExercises',
          );
          const safeCustomExercises = customExerciseRows.map(
            ({ isCustom, exerciseData, ...row }) => {
              if (!isCustom) {
                throw new ValidationRepositoryError(
                  'Malformed custom exercise export data',
                  { recordKind: 'custom_exercise' },
                );
              }
              return {
                ...row,
                snapshot: parseCustomExerciseSnapshot(exerciseData),
              };
            },
          );

          return {
            workoutTemplates: safeTemplates,
            workoutSessions: safeSessions,
            trainingPrograms: safePrograms,
            customExercises: safeCustomExercises,
          };
        }),
      'Failed to load data export workout projection',
    );
  }
}
