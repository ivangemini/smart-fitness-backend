import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import type { CoachExportOutcome } from '../privacy/data-access-export-coach-contract.js';
import { coachAgentRuns } from '../schema/coach/coach-agent-runs.js';
import {
  coachRuns,
  type CoachDomain,
  type CoachRequestType,
  type CoachRunStatus,
} from '../schema/coach/coach-runs.js';
import { users } from '../schema/users.js';
import { validateCoachExportRunStageLifecycle } from './data-access-export-coach-lifecycle.js';
import { parseCoachExportOutcome } from './data-access-export-coach-result-parser.js';

export const DATA_ACCESS_EXPORT_MAX_COACH_RUNS = 500 as const;
export const DATA_ACCESS_EXPORT_MAX_COACH_STAGES = 5_000 as const;

export type DataAccessExportCoachRunRecord = {
  domain: CoachDomain;
  requestType: CoachRequestType;
  status: CoachRunStatus;
  requestedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  outcome: CoachExportOutcome;
  stages: readonly {
    sequence: number;
    name: string;
    status: CoachRunStatus;
    startedAt: Date | null;
    completedAt: Date | null;
  }[];
};

const invalidCoachHistory = (field: string): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed Coach export history', { field });

const assertBound = (actual: number, maximum: number, field: string): void => {
  if (actual <= maximum) return;
  throw new ValidationRepositoryError(
    'Data export Coach record limit exceeded',
    {
      [field]: maximum,
    },
  );
};

const RUN_STATUSES: readonly CoachRunStatus[] = [
  'queued',
  'running',
  'completed',
  'rejected',
  'failed',
];

const isRunStatus = (value: string): value is CoachRunStatus =>
  RUN_STATUSES.includes(value as CoachRunStatus);

const validateRunTimestamps = (run: {
  status: CoachRunStatus;
  requestedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
}): void => {
  if (!Number.isFinite(run.requestedAt.getTime())) {
    throw invalidCoachHistory('run.requestedAt');
  }
  if (run.startedAt && !Number.isFinite(run.startedAt.getTime())) {
    throw invalidCoachHistory('run.startedAt');
  }
  if (run.completedAt && !Number.isFinite(run.completedAt.getTime())) {
    throw invalidCoachHistory('run.completedAt');
  }
  if (run.startedAt && run.startedAt < run.requestedAt) {
    throw invalidCoachHistory('run.startedAt');
  }
  if (run.completedAt && run.completedAt < (run.startedAt ?? run.requestedAt)) {
    throw invalidCoachHistory('run.completedAt');
  }
  if (run.status === 'queued' && (run.startedAt || run.completedAt)) {
    throw invalidCoachHistory('run.queuedTimestamps');
  }
  if (run.status === 'running' && (!run.startedAt || run.completedAt)) {
    throw invalidCoachHistory('run.runningTimestamps');
  }
  if (
    (run.status === 'completed' || run.status === 'rejected') &&
    (!run.startedAt || !run.completedAt)
  ) {
    throw invalidCoachHistory('run.terminalTimestamps');
  }
  if (run.status === 'failed' && !run.completedAt) {
    throw invalidCoachHistory('run.failedCompletedAt');
  }
};

const validateStage = (stage: {
  sequence: number;
  name: string;
  status: CoachRunStatus;
  startedAt: Date | null;
  completedAt: Date | null;
}): void => {
  if (!Number.isInteger(stage.sequence) || stage.sequence < 1) {
    throw invalidCoachHistory('stage.sequence');
  }
  if (!stage.name.trim() || stage.name.length > 96) {
    throw invalidCoachHistory('stage.name');
  }
  if (!isRunStatus(stage.status)) throw invalidCoachHistory('stage.status');
  if (stage.startedAt && !Number.isFinite(stage.startedAt.getTime())) {
    throw invalidCoachHistory('stage.startedAt');
  }
  if (stage.completedAt && !Number.isFinite(stage.completedAt.getTime())) {
    throw invalidCoachHistory('stage.completedAt');
  }
  if (stage.completedAt && !stage.startedAt) {
    throw invalidCoachHistory('stage.completedWithoutStart');
  }
  if (
    stage.startedAt &&
    stage.completedAt &&
    stage.completedAt < stage.startedAt
  ) {
    throw invalidCoachHistory('stage.completedAt');
  }
  if (stage.status === 'running' && !stage.startedAt) {
    throw invalidCoachHistory('stage.runningStartedAt');
  }
  if (
    (stage.status === 'completed' ||
      stage.status === 'rejected' ||
      stage.status === 'failed') &&
    !stage.completedAt
  ) {
    throw invalidCoachHistory('stage.terminalCompletedAt');
  }
};

export class DataAccessExportCoachRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<readonly DataAccessExportCoachRunRecord[] | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );
          const [owner] = await transaction
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const runRows = await transaction
            .select({
              id: coachRuns.id,
              domain: coachRuns.domain,
              requestType: coachRuns.requestType,
              status: coachRuns.status,
              result: coachRuns.result,
              error: coachRuns.error,
              requestedAt: coachRuns.requestedAt,
              startedAt: coachRuns.startedAt,
              completedAt: coachRuns.completedAt,
            })
            .from(coachRuns)
            .where(eq(coachRuns.userId, ownerUserId))
            .orderBy(
              asc(coachRuns.requestedAt),
              asc(coachRuns.createdAt),
              asc(coachRuns.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_COACH_RUNS + 1);
          assertBound(
            runRows.length,
            DATA_ACCESS_EXPORT_MAX_COACH_RUNS,
            'maxCoachRuns',
          );

          const runIds = runRows.map((run) => run.id);
          const stageRows =
            runIds.length === 0
              ? []
              : await transaction
                  .select({
                    coachRunId: coachAgentRuns.coachRunId,
                    userId: coachAgentRuns.userId,
                    sequence: coachAgentRuns.sequence,
                    name: coachAgentRuns.agentName,
                    status: coachAgentRuns.status,
                    startedAt: coachAgentRuns.startedAt,
                    completedAt: coachAgentRuns.completedAt,
                  })
                  .from(coachAgentRuns)
                  .where(inArray(coachAgentRuns.coachRunId, runIds))
                  .orderBy(
                    asc(coachAgentRuns.coachRunId),
                    asc(coachAgentRuns.sequence),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_COACH_STAGES + 1);
          assertBound(
            stageRows.length,
            DATA_ACCESS_EXPORT_MAX_COACH_STAGES,
            'maxCoachStages',
          );

          const runIdSet = new Set(runIds);
          const stagesByRun = new Map<
            string,
            Array<{
              sequence: number;
              name: string;
              status: CoachRunStatus;
              startedAt: Date | null;
              completedAt: Date | null;
            }>
          >();
          const sequenceKeys = new Set<string>();

          for (const stage of stageRows) {
            if (
              !runIdSet.has(stage.coachRunId) ||
              stage.userId !== ownerUserId
            ) {
              throw invalidCoachHistory('stage.ownership');
            }
            validateStage(stage);
            const key = `${stage.coachRunId}:${stage.sequence}`;
            if (sequenceKeys.has(key)) {
              throw invalidCoachHistory('stage.sequenceDuplicate');
            }
            sequenceKeys.add(key);
            const safeStage = {
              sequence: stage.sequence,
              name: stage.name,
              status: stage.status,
              startedAt: stage.startedAt,
              completedAt: stage.completedAt,
            };
            const current = stagesByRun.get(stage.coachRunId);
            if (current) current.push(safeStage);
            else stagesByRun.set(stage.coachRunId, [safeStage]);
          }

          return runRows.map(({ id, result, error, ...run }) => {
            validateRunTimestamps(run);
            const stages = stagesByRun.get(id) ?? [];
            validateCoachExportRunStageLifecycle(run, stages);
            return {
              ...run,
              outcome: parseCoachExportOutcome({
                domain: run.domain,
                requestType: run.requestType,
                status: run.status,
                result,
                error,
              }),
              stages,
            };
          });
        }),
      'Failed to load data export Coach projection',
    );
  }
}
