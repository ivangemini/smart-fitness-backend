import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { bodyMeasurements } from '../schema/fitness/body-measurements.js';
import { recoveryCheckIns } from '../schema/fitness/recovery-check-ins.js';
import { trainingPrograms } from '../schema/fitness/training-programs.js';
import { weightHistory } from '../schema/fitness/weight-history.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { workoutTemplates } from '../schema/fitness/workout-templates.js';
import { BaseRepository } from './base.js';

export class TrainerEvidenceRepository extends BaseRepository {
  async listWorkoutHistorySummary(clientUserId: string, limit = 20) {
    return this.execute(
      () =>
        this.db
          .select({
            sessionId: workoutSessions.id,
            templateId: workoutSessions.workoutTemplateId,
            startedAt: workoutSessions.startedAt,
            endedAt: workoutSessions.endedAt,
            durationMinutes: workoutSessions.durationMinutes,
            exerciseCount: sql<number>`(
              select count(*)::int
              from workout_session_exercises e
              where e.workout_session_id = ${workoutSessions.id}
            )`,
            completedSetCount: sql<number>`(
              select count(*)::int
              from workout_sets s
              where s.workout_session_id = ${workoutSessions.id}
                and s.completed = true
            )`,
            volume: sql<number>`(
              select coalesce(sum(s.weight * s.reps), 0)::double precision
              from workout_sets s
              where s.workout_session_id = ${workoutSessions.id}
                and s.completed = true
            )`,
          })
          .from(workoutSessions)
          .where(
            and(
              eq(workoutSessions.userId, clientUserId),
              eq(workoutSessions.status, 'completed'),
              isNull(workoutSessions.deletedAt),
            ),
          )
          .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
          .limit(limit),
      'Failed to load trainer workout-history evidence',
    );
  }

  async listWorkoutTemplates(clientUserId: string, limit = 50) {
    return this.execute(
      () =>
        this.db
          .select({
            id: workoutTemplates.id,
            name: workoutTemplates.name,
            goal: workoutTemplates.goal,
            difficulty: workoutTemplates.difficulty,
            durationWeeks: workoutTemplates.durationWeeks,
            cadencePerWeek: workoutTemplates.cadencePerWeek,
          })
          .from(workoutTemplates)
          .where(
            and(
              eq(workoutTemplates.userId, clientUserId),
              isNull(workoutTemplates.deletedAt),
            ),
          )
          .orderBy(desc(workoutTemplates.updatedAt), desc(workoutTemplates.id))
          .limit(limit),
      'Failed to load trainer workout-template evidence',
    );
  }

  async listTrainingPrograms(clientUserId: string, limit = 20) {
    return this.execute(
      () =>
        this.db
          .select({
            id: trainingPrograms.id,
            name: trainingPrograms.name,
            goal: trainingPrograms.goal,
            difficulty: trainingPrograms.difficulty,
            durationWeeks: trainingPrograms.durationWeeks,
            isActive: trainingPrograms.isActive,
            startedAt: trainingPrograms.startedAt,
            endedAt: trainingPrograms.endedAt,
          })
          .from(trainingPrograms)
          .where(
            and(
              eq(trainingPrograms.userId, clientUserId),
              isNull(trainingPrograms.deletedAt),
            ),
          )
          .orderBy(desc(trainingPrograms.updatedAt), desc(trainingPrograms.id))
          .limit(limit),
      'Failed to load trainer training-program evidence',
    );
  }

  async loadProgressSummary(clientUserId: string) {
    return this.execute(async () => {
      const [weights, measurements] = await Promise.all([
        this.db
          .select({
            id: weightHistory.id,
            measuredAt: weightHistory.measuredAt,
            value: weightHistory.value,
            unit: weightHistory.unit,
          })
          .from(weightHistory)
          .where(
            and(
              eq(weightHistory.userId, clientUserId),
              isNull(weightHistory.deletedAt),
            ),
          )
          .orderBy(desc(weightHistory.measuredAt), desc(weightHistory.id))
          .limit(12),
        this.db
          .select({
            id: bodyMeasurements.id,
            measuredAt: bodyMeasurements.measuredAt,
            measurementType: bodyMeasurements.measurementType,
            bodyPart: bodyMeasurements.bodyPart,
            value: bodyMeasurements.value,
            unit: bodyMeasurements.unit,
          })
          .from(bodyMeasurements)
          .where(
            and(
              eq(bodyMeasurements.userId, clientUserId),
              isNull(bodyMeasurements.deletedAt),
            ),
          )
          .orderBy(desc(bodyMeasurements.measuredAt), desc(bodyMeasurements.id))
          .limit(24),
      ]);
      return { weights, measurements };
    }, 'Failed to load trainer progress evidence');
  }

  async listRecoverySummary(clientUserId: string, limit = 14) {
    return this.execute(
      () =>
        this.db
          .select({
            id: recoveryCheckIns.id,
            recordedAt: recoveryCheckIns.recordedAt,
            sleepDurationHours: recoveryCheckIns.sleepDurationHours,
            sleepQuality: recoveryCheckIns.sleepQuality,
            fatigue: recoveryCheckIns.fatigue,
            soreness: recoveryCheckIns.soreness,
            stress: recoveryCheckIns.stress,
            painInterference: recoveryCheckIns.painInterference,
            readiness: recoveryCheckIns.readiness,
          })
          .from(recoveryCheckIns)
          .where(
            and(
              eq(recoveryCheckIns.userId, clientUserId),
              isNull(recoveryCheckIns.deletedAt),
            ),
          )
          .orderBy(desc(recoveryCheckIns.recordedAt), desc(recoveryCheckIns.id))
          .limit(limit),
      'Failed to load trainer recovery evidence',
    );
  }
}
