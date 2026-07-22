import type { Database } from '../../db/client.js';
import { AppError, isAppError } from '../../lib/errors.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildStrengthCoachContext,
  STRENGTH_CONTEXT_SCHEMA_VERSION,
  type StrengthCoachContext,
} from '../../modules/coach/context/strength-context-builder.js';
import {
  evaluateStrengthDataCompleteness,
  STRENGTH_DATA_COMPLETENESS_POLICY_VERSION,
} from '../../modules/coach/workers/strength-data-completeness.worker.js';
import {
  calculateStrengthMetrics,
  STRENGTH_METRICS_POLICY_VERSION,
  type StrengthMetricSet,
} from '../../modules/coach/workers/strength-metrics.worker.js';
import {
  createMockStrengthProposal,
  MOCK_STRENGTH_PROPOSAL_POLICY_VERSION,
} from '../../modules/coach/workers/mock-strength-proposal.worker.js';
import {
  STRENGTH_GUARDRAIL_POLICY_VERSION,
  validateStrengthProposal,
} from '../../modules/coach/workers/strength-guardrail.worker.js';
import type { CoachRequestType, CoachRunError, CoachRunStatus } from '../../schema/coach/index.js';

export type StartStrengthCoachRunInput = {
  requestType: CoachRequestType;
  requestedSessionId?: string;
  historyLimit?: number;
  idempotencyKey?: string;
};

export type StrengthCoachOrchestrator = {
  startRun(userId: string, input: StartStrengthCoachRunInput): Promise<CoachRunWithAgents>;
  getRun(userId: string, runId: string): Promise<CoachRunWithAgents>;
};

const STRENGTH_CONTEXT_POLICY_VERSION = `strength-context-v${STRENGTH_CONTEXT_SCHEMA_VERSION}`;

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

const assertRunTransition = (current: CoachRunStatus, next: CoachRunStatus): void => {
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

const getMetricSets = (context: StrengthCoachContext): StrengthMetricSet[] =>
  context.sessions.flatMap((session) =>
    session.sets.map((set) => ({
      exerciseId: set.exerciseId,
      weight: set.weight,
      reps: set.reps,
      completed: set.completed,
      actualRpe: set.actualRpe,
    })),
  );

const getPrimaryMetricSets = (context: StrengthCoachContext): StrengthMetricSet[] =>
  context.sessions
    .find((session) => session.id === context.primarySessionId)
    ?.sets.map((set) => ({
      exerciseId: set.exerciseId,
      weight: set.weight,
      reps: set.reps,
      completed: set.completed,
      actualRpe: set.actualRpe,
    })) ?? [];

export const createStrengthCoachOrchestrator = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    now?: () => Date;
  } = {},
): StrengthCoachOrchestrator => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());

  const getRun = async (userId: string, runId: string): Promise<CoachRunWithAgents> => {
    const run = await repositories.coachRuns.getWithAgents(runId, userId);
    if (!run) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }
    return run;
  };

  const startRun = async (
    userId: string,
    input: StartStrengthCoachRunInput,
  ): Promise<CoachRunWithAgents> => {
    if (input.idempotencyKey) {
      const existing = await repositories.coachRuns.findByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (existing) {
        return getRun(userId, existing.id);
      }
    }

    const policyVersions = {
      context: STRENGTH_CONTEXT_POLICY_VERSION,
      completeness: STRENGTH_DATA_COMPLETENESS_POLICY_VERSION,
      metrics: STRENGTH_METRICS_POLICY_VERSION,
      proposal: MOCK_STRENGTH_PROPOSAL_POLICY_VERSION,
      guardrail: STRENGTH_GUARDRAIL_POLICY_VERSION,
    };
    const requestData = {
      requestType: input.requestType,
      ...(input.requestedSessionId ? { requestedSessionId: input.requestedSessionId } : {}),
      ...(input.historyLimit === undefined ? {} : { historyLimit: input.historyLimit }),
    };
    let run = await repositories.coachRuns.createRun({
      userId,
      domain: 'strength',
      requestType: input.requestType,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      requestData,
      policyVersions,
      requestedAt: now(),
    });
    let sequence = 0;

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

    const executeAgent = async <T>(inputSnapshot: Record<string, unknown>, definition: {
      name: string;
      policyVersion: string;
      execute(): T;
    }): Promise<T> => {
      sequence += 1;
      const startedAt = now();
      const agentRun = await repositories.coachRuns.createAgentRun({
        coachRunId: run.id,
        userId,
        sequence,
        agentName: definition.name,
        status: 'running',
        policyVersion: definition.policyVersion,
        inputSnapshot,
        startedAt,
      });

      try {
        const output = definition.execute();
        await repositories.coachRuns.updateAgentRun({
          id: agentRun.id,
          userId,
          status: 'completed',
          output: toJsonRecord(output),
          completedAt: now(),
          updatedAt: now(),
        });
        return output;
      } catch (error) {
        await repositories.coachRuns.updateAgentRun({
          id: agentRun.id,
          userId,
          status: 'failed',
          error: toCoachRunError(error),
          completedAt: now(),
          updatedAt: now(),
        });
        throw error;
      }
    };

    try {
      await transitionRun('running', { startedAt: now() });
      const context = await buildStrengthCoachContext(
        repositories.strengthContext,
        {
          userId,
          ...(input.requestedSessionId ? { requestedSessionId: input.requestedSessionId } : {}),
          ...(input.historyLimit === undefined ? {} : { historyLimit: input.historyLimit }),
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

      const completeness = await executeAgent(
        { history: context.history, primarySessionId: context.primarySessionId },
        {
          name: 'strength-data-completeness',
          policyVersion: STRENGTH_DATA_COMPLETENESS_POLICY_VERSION,
          execute: () => evaluateStrengthDataCompleteness(context),
        },
      );

      if (completeness.status === 'insufficient') {
        await transitionRun('rejected', {
          result: toJsonRecord({
            kind: 'strength-run-rejected',
            completeness,
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      const metrics = await executeAgent(
        { sessionCount: context.sessions.length, completedSetCount: context.history.completedSetCount },
        {
          name: 'strength-metrics',
          policyVersion: STRENGTH_METRICS_POLICY_VERSION,
          execute: () => calculateStrengthMetrics(getMetricSets(context)),
        },
      );

      if (input.requestType === 'session_review') {
        await transitionRun('completed', {
          result: toJsonRecord({
            kind: 'strength-session-review',
            completeness,
            metrics,
            primarySessionId: context.primarySessionId,
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      const proposal = await executeAgent(
        { primarySessionId: context.primarySessionId },
        {
          name: 'mock-strength-proposal',
          policyVersion: MOCK_STRENGTH_PROPOSAL_POLICY_VERSION,
          execute: () => createMockStrengthProposal(context),
        },
      );
      const primaryMetrics = calculateStrengthMetrics(getPrimaryMetricSets(context));
      const guardrail = await executeAgent(
        {
          previousTonnage: primaryMetrics.totalTonnage,
          proposedSetCount: proposal.sets.length,
        },
        {
          name: 'strength-guardrail',
          policyVersion: STRENGTH_GUARDRAIL_POLICY_VERSION,
          execute: () =>
            validateStrengthProposal(
              primaryMetrics.totalTonnage,
              proposal.sets.map((set) => ({
                exerciseId: set.exerciseId,
                weight: set.weight,
                reps: set.reps,
                targetRpe: set.targetRpe,
              })),
            ),
        },
      );

      const finalStatus: CoachRunStatus = guardrail.status === 'blocked' ? 'rejected' : 'completed';
      await transitionRun(finalStatus, {
        result: toJsonRecord({
          kind: 'strength-next-workout-proposal',
          completeness,
          metrics,
          proposal,
          guardrail,
        }),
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
