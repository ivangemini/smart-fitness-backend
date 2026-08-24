import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { bodyMeasurements } from '../schema/fitness/body-measurements.js';
import { recoveryCheckIns } from '../schema/fitness/recovery-check-ins.js';
import { trainingPrograms } from '../schema/fitness/training-programs.js';
import { weightHistory } from '../schema/fitness/weight-history.js';
import { workoutSessionExercises } from '../schema/fitness/workout-session-exercises.js';
import { workoutSessions } from '../schema/fitness/workout-sessions.js';
import { workoutSets } from '../schema/fitness/workout-sets.js';
import { workoutTemplates } from '../schema/fitness/workout-templates.js';
import { BaseRepository } from './base.js';

export class TrainerEvidenceRepository extends BaseRepository {
  async listWorkoutHistorySummary(clientUserId: string, limit = 20) {
    return this.execute(async () => {
      const sessions = await this.db
        .select({
          sessionId: workoutSessions.id,
          templateId: workoutSessions.workoutTemplateId,
          startedAt: workoutSessions.startedAt,
          endedAt: workoutSessions.endedAt,
          durationMinutes: workoutSessions.durationMinutes,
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
        .limit(limit);

      if (sessions.length === 0) return [];
      const sessionIds = sessions.map((session) => session.sessionId);
      const [exerciseCounts, setAggregates] = await Promise.all([
        this.db
          .select({
            sessionId: workoutSessionExercises.workoutSessionId,
            exerciseCount: sql<number>`count(*)::int`,
          })
          .from(workoutSessionExercises)
          .where(
            and(
              eq(workoutSessionExercises.userId, clientUserId),
              inArray(workoutSessionExercises.workoutSessionId, sessionIds),
            ),
          )
          .groupBy(workoutSessionExercises.workoutSessionId),
        this.db
          .select({
            sessionId: workoutSets.workoutSessionId,
            completedSetCount: sql<number>`count(*)::int`,
            volume: sql<number>`coalesce(sum(${workoutSets.weight} * ${workoutSets.reps}), 0)::double precision`,
          })
          .from(workoutSets)
          .where(
            and(
              eq(workoutSets.userId, clientUserId),
              inArray(workoutSets.workoutSessionId, sessionIds),
              eq(workoutSets.completed, true),
            ),
          )
          .groupBy(workoutSets.workoutSessionId),
      ]);

      const exerciseCountBySession = new Map(
        exerciseCounts.map((row) => [row.sessionId, row.exerciseCount]),
      );
      const setAggregateBySession = new Map(
        setAggregates.map((row) => [
          row.sessionId,
          {
            completedSetCount: row.completedSetCount,
            volume: row.volume,
          },
        ]),
      );

      return sessions.map((session) => {
        const setAggregate = setAggregateBySession.get(session.sessionId);
        return {
          ...session,
          exerciseCount: exerciseCountBySession.get(session.sessionId) ?? 0,
          completedSetCount: setAggregate?.completedSetCount ?? 0,
          volume: setAggregate?.volume ?? 0,
        };
      });
    }, 'Failed to load trainer workout-history evidence');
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
