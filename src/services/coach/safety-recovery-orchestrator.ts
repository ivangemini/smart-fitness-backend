import type { Database } from '../../db/client.js';
import { AppError, isAppError } from '../../lib/errors.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildSafetyRecoveryContext,
  SAFETY_RECOVERY_CONTEXT_SCHEMA_VERSION,
} from '../../modules/coach/context/safety-recovery-context-builder.js';
import {
  evaluateSafetyRecoveryReadiness,
  SAFETY_RECOVERY_READINESS_POLICY_VERSION,
} from '../../modules/coach/workers/safety-recovery-readiness.worker.js';
import type { CoachRunError, CoachRunStatus } from '../../schema/coach/index.js';

export type StartSafetyRecoveryRunInput = {
  lookbackDays?: number;
  idempotencyKey?: string;
};

export type SafetyRecoveryOrchestrator = {
  startRun(
    userId: string,
    input?: StartSafetyRecoveryRunInput,
  ): Promise<CoachRunWithAgents>;
  getRun(userId: string, runId: string): Promise<CoachRunWithAgents>;
};

const SAFETY_RECOVERY_CONTEXT_POLICY_VERSION =
  `safety-recovery-context-v${SAFETY_RECOVERY_CONTEXT_SCHEMA_VERSION}`;

const toJsonRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
};

const toCoachRunError = (error: unknown): CoachRunError => {
  if (isAppError(error)) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    };
  }
  return {
    code: 'COACH_RUN_FAILED',
    message: error instanceof Error ? error.message : 'Coach run failed',
  };
};

const assertRunTransition = (
  current: CoachRunStatus,
  next: CoachRunStatus,
): void => {
  const allowed: Record<CoachRunStatus, readonly CoachRunStatus[]> = {
    queued: ['running', 'failed'],
    running: ['completed', 'rejected', 'failed'],
    completed: [],
    rejected: [],
    failed: [],
  };
  if (!allowed[current].includes(next)) {
    throw new Error(`Invalid coach run transition: ${current} -> ${next}`);
  }
};

export const createSafetyRecoveryOrchestrator = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    now?: () => Date;
  } = {},
): SafetyRecoveryOrchestrator => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());

  const getRun = async (
    userId: string,
    runId: string,
  ): Promise<CoachRunWithAgents> => {
    const run = await repositories.coachRuns.getWithAgents(runId, userId);
    if (!run) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }
    return run;
  };

  const startRun = async (
    userId: string,
    input: StartSafetyRecoveryRunInput = {},
  ): Promise<CoachRunWithAgents> => {
    if (input.idempotencyKey) {
      const existing = await repositories.coachRuns.findByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (existing) return getRun(userId, existing.id);
    }

    const requestedAt = now();
    const requestData = {
      requestType: 'safety_recovery_review',
      ...(input.lookbackDays === undefined
        ? {}
        : { lookbackDays: input.lookbackDays }),
    };
    const policyVersions = {
      context: SAFETY_RECOVERY_CONTEXT_POLICY_VERSION,
      readiness: SAFETY_RECOVERY_READINESS_POLICY_VERSION,
    };
    let run = await repositories.coachRuns.createRun({
      userId,
      domain: 'safety_recovery',
      requestType: 'safety_recovery_review',
      ...(input.idempotencyKey
        ? { idempotencyKey: input.idempotencyKey }
        : {}),
      requestData,
      policyVersions,
      requestedAt,
    });

    const transitionRun = async (
      status: CoachRunStatus,
      patch: {
        contextSnapshot?: Record<string, unknown> | null;
        result?: Record<string, unknown> | null;
        error?: CoachRunError | null;
        startedAt?: Date | null;
        completedAt?: Date | null;
      } = {},
    ) => {
      assertRunTransition(run.status, status);
      run = await repositories.coachRuns.updateRun({
        id: run.id,
        userId,
        status,
        ...patch,
        updatedAt: now(),
      });
      return run;
    };

    try {
      await transitionRun('running', { startedAt: now() });
      const context = await buildSafetyRecoveryContext(
        {
          listActiveLimitations: (requestedUserId) =>
            repositories.userLimitations.listActiveForUser(requestedUserId),
          listRecentCheckIns: (requestedUserId, since, limit) =>
            repositories.recoveryCheckIns.listRecentForUser(
              requestedUserId,
              since,
              limit,
            ),
        },
        {
          userId,
          ...(input.lookbackDays === undefined
            ? {}
            : { lookbackDays: input.lookbackDays }),
        },
        now(),
      );
      run = await repositories.coachRuns.updateRun({
        id: run.id,
        userId,
        status: 'running',
        contextSnapshot: toJsonRecord(context),
        updatedAt: now(),
      });

      const agentStartedAt = now();
      const agentRun = await repositories.coachRuns.createAgentRun({
        coachRunId: run.id,
        userId,
        sequence: 1,
        agentName: 'safety-recovery-readiness',
        status: 'running',
        policyVersion: SAFETY_RECOVERY_READINESS_POLICY_VERSION,
        inputSnapshot: {
          summary: context.summary,
          limitationCount: context.limitations.length,
          recoveryCheckInCount: context.recoveryCheckIns.length,
        },
        startedAt: agentStartedAt,
      });

      const readiness = evaluateSafetyRecoveryReadiness(context);
      await repositories.coachRuns.updateAgentRun({
        id: agentRun.id,
        userId,
        status: 'completed',
        output: toJsonRecord(readiness),
        completedAt: now(),
        updatedAt: now(),
      });

      const rejected =
        readiness.status === 'blocked' || readiness.status === 'needs_input';
      const result = rejected
        ? {
            kind: 'safety-recovery-run-rejected',
            reason:
              readiness.status === 'blocked'
                ? 'safety_recovery_hard_block'
                : 'safety_recovery_input_required',
            readiness,
          }
        : {
            kind: 'safety-recovery-review',
            readiness,
          };
      await transitionRun(rejected ? 'rejected' : 'completed', {
        result: toJsonRecord(result),
        completedAt: now(),
      });
      return getRun(userId, run.id);
    } catch (error) {
      if (run.status === 'queued' || run.status === 'running') {
        await transitionRun('failed', {
          error: toCoachRunError(error),
          completedAt: now(),
        });
      }
      throw error;
    }
  };

  return { startRun, getRun };
};
