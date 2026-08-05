import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportWorkouts } from '../src/privacy/data-access-export-workouts-projection.js';
import type { DataAccessExportWorkoutRecords } from '../src/repositories/data-access-export-workouts-repository.js';
import {
  parseCustomExerciseSnapshot,
  parseTrainingProgramSnapshot,
  parseWorkoutTemplateSnapshot,
} from '../src/repositories/data-access-export-workouts-snapshot-parser.js';

const templateSnapshot = () => ({
  schemaVersion: 1 as const,
  duration: '45 min',
  exercises: [
    {
      id: 'exercise-internal-id',
      name: 'Bench Press',
      muscleGroup: 'chest',
      isCustom: false,
      createdAt: '2026-08-01T08:00:00.000Z',
    },
  ],
  prescription: [
    {
      sourceSetId: 'source-set-internal-id',
      exerciseId: 'exercise-internal-id',
      exerciseName: 'Bench Press',
      weight: 80,
      reps: 8,
      targetRpe: 8,
      adjustment: 'increase' as const,
      rationaleCode: 'internal-rationale-code',
    },
  ],
  coachMetadata: {
    schemaVersion: 1 as const,
    runId: 'coach-run-internal-id',
    sourceSessionId: 'source-session-internal-id',
    strategy: 'progress' as const,
    confirmedAt: '2026-08-01T09:00:00.000Z',
  },
  isCustom: true,
});

const programSnapshot = () => ({
  schemaVersion: 1 as const,
  days: [
    {
      id: 'program-day-internal-id',
      weekday: 'monday' as const,
      workoutTemplateId: 'template-internal-id',
      workoutTemplateName: 'Upper Day',
      notes: 'Controlled tempo',
      restDay: false,
    },
  ],
  progression: {
    targetReps: 10,
    targetWeight: 82.5,
    rir: 2,
    strategy: 'double progression',
  },
  isCustom: true,
  metadata: { privateInternalValue: 'must-not-export' },
  cadencePerWeek: 4,
});

const customExerciseSnapshot = () => ({
  schemaVersion: 1 as const,
  aliases: ['Cable fly'],
  category: 'strength',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['front delts'],
  equipment: ['cable'],
  movementPattern: ['horizontal adduction'],
  difficulty: 'intermediate' as const,
  exerciseType: 'isolation' as const,
  unilateral: false,
  tags: ['hypertrophy'],
  instructions: ['Keep the shoulder blades stable.'],
  tips: ['Use a controlled eccentric.'],
  commonMistakes: ['Excessive shoulder rotation.'],
  estimatedSetupTime: 45,
  notes: 'User note',
  source: 'user' as const,
  favorite: true,
  metadata: { importedRecordId: 'internal-import-id' },
});

describe('data access export workout snapshot parsing', () => {
  it('rebuilds strict allowlisted snapshots without internal references', () => {
    const template = parseWorkoutTemplateSnapshot(templateSnapshot());
    const program = parseTrainingProgramSnapshot(programSnapshot());
    const exercise = parseCustomExerciseSnapshot(customExerciseSnapshot());

    expect(template).toMatchObject({
      duration: '45 min',
      exercises: [{ name: 'Bench Press', muscleGroup: 'chest' }],
      prescription: [
        {
          exerciseName: 'Bench Press',
          weight: 80,
          reps: 8,
          targetRpe: 8,
          adjustment: 'increase',
        },
      ],
      coachStrategy: 'progress',
    });
    expect(program).toMatchObject({
      cadencePerWeek: 4,
      days: [
        {
          weekday: 'monday',
          workoutTemplateName: 'Upper Day',
          notes: 'Controlled tempo',
          restDay: false,
        },
      ],
    });
    expect(exercise).toMatchObject({
      aliases: ['Cable fly'],
      primaryMuscles: ['chest'],
      source: 'user',
      favorite: true,
    });

    const serialized = JSON.stringify({ template, program, exercise });
    for (const forbidden of [
      'exercise-internal-id',
      'source-set-internal-id',
      'internal-rationale-code',
      'coach-run-internal-id',
      'source-session-internal-id',
      'program-day-internal-id',
      'template-internal-id',
      'privateInternalValue',
      'internal-import-id',
      'metadata',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('fails closed on duplicates, broken references and unknown fields', () => {
    const duplicateTemplate = templateSnapshot();
    duplicateTemplate.exercises.push({ ...duplicateTemplate.exercises[0]! });
    expect(() => parseWorkoutTemplateSnapshot(duplicateTemplate)).toThrow(
      ValidationRepositoryError,
    );

    const brokenTemplate = templateSnapshot();
    brokenTemplate.prescription[0]!.exerciseId = 'missing-exercise';
    expect(() => parseWorkoutTemplateSnapshot(brokenTemplate)).toThrow(
      ValidationRepositoryError,
    );

    const duplicateProgram = programSnapshot();
    duplicateProgram.days.push({ ...duplicateProgram.days[0]! });
    expect(() => parseTrainingProgramSnapshot(duplicateProgram)).toThrow(
      ValidationRepositoryError,
    );

    expect(() =>
      parseCustomExerciseSnapshot({
        ...customExerciseSnapshot(),
        unexpected: true,
      }),
    ).toThrow(ValidationRepositoryError);
  });
});

describe('data access export workout projection', () => {
  it('serializes the registered surface without ownership or revision fields', () => {
    const records: DataAccessExportWorkoutRecords = {
      workoutTemplates: [
        {
          name: 'Upper Day',
          description: 'Primary upper-body session',
          goal: 'hypertrophy',
          difficulty: 'intermediate',
          durationWeeks: 1,
          cadencePerWeek: 1,
          snapshot: parseWorkoutTemplateSnapshot(templateSnapshot()),
          createdAt: new Date('2026-08-01T07:00:00.000Z'),
          updatedAt: new Date('2026-08-01T09:00:00.000Z'),
        },
      ],
      workoutSessions: [
        {
          startedAt: new Date('2026-08-02T10:00:00.000Z'),
          endedAt: new Date('2026-08-02T11:00:00.000Z'),
          durationMinutes: 60,
          status: 'completed',
          notes: 'Good session',
          exercises: [
            {
              exerciseName: 'Bench Press',
              exerciseOrder: 0,
              sets: [
                {
                  setOrder: 0,
                  weight: 80,
                  reps: 8,
                  completed: true,
                  targetRpe: 8,
                  actualRpe: 8.5,
                  createdAt: new Date('2026-08-02T10:10:00.000Z'),
                },
              ],
            },
          ],
          createdAt: new Date('2026-08-02T11:01:00.000Z'),
        },
      ],
      trainingPrograms: [
        {
          name: 'Four Day Program',
          description: null,
          goal: 'hypertrophy',
          difficulty: 'intermediate',
          durationWeeks: 8,
          isActive: true,
          startedAt: new Date('2026-08-01T00:00:00.000Z'),
          endedAt: null,
          snapshot: parseTrainingProgramSnapshot(programSnapshot()),
          createdAt: new Date('2026-08-01T00:00:00.000Z'),
          updatedAt: new Date('2026-08-01T01:00:00.000Z'),
        },
      ],
      customExercises: [
        {
          name: 'Cable Fly Variant',
          muscleGroup: 'chest',
          snapshot: parseCustomExerciseSnapshot(customExerciseSnapshot()),
          createdAt: new Date('2026-08-03T00:00:00.000Z'),
          updatedAt: new Date('2026-08-03T01:00:00.000Z'),
        },
      ],
    };

    const projection = projectDataAccessExportWorkouts(records);
    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'workouts_programs_and_exercises',
      workoutTemplates: [{ name: 'Upper Day' }],
      workoutSessions: [
        {
          status: 'completed',
          exercises: [
            {
              exerciseName: 'Bench Press',
              sets: [{ weight: 80, reps: 8, actualRpe: 8.5 }],
            },
          ],
        },
      ],
      trainingPrograms: [{ name: 'Four Day Program', cadencePerWeek: 4 }],
      customExercises: [{ name: 'Cable Fly Variant', favorite: true }],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      'userId',
      'deviceId',
      'updatedBy',
      'revision',
      'deletedAt',
      'templateData',
      'programData',
      'exerciseData',
      'sessionData',
      'workoutSessionId',
      'workoutSessionExerciseId',
      'exerciseId',
      'runId',
      'sourceSessionId',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
