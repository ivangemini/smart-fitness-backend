import type { Database } from '../../db/client.js';
import { AppError, isAppError } from '../../lib/errors.js';
import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
  evaluateCombinedCoachProposal,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunError, CoachRunStatus } from '../../schema/coach/index.js';
import {
  createNutritionCoachOrchestrator,
  type NutritionCoachOrchestrator,
} from './nutrition-coach-orchestrator.js';
import {
  createSafetyRecoveryOrchestrator,
  type SafetyRecoveryOrchestrator,
} from './safety-recovery-orchestrator.js';
import {
  createStrengthCoachOrchestrator,
  type StrengthCoachOrchestrator,
} from './strength-coach-orchestrator.js';

export type StartCombinedCoachProposalRunInput = {
  requestedSessionId?: string;
  strengthHistoryLimit?: number;
  nutritionLookbackDays?: number;
  safetyLookbackDays?: number;
  idempotencyKey?: string;
};

export type CombinedCoachProposalOrchestrator = {
  startRun(
    userId: string,
    input?: StartCombinedCoachProposalRunInput,
  ): Promise<CoachRunWithAgents>;
  getRun(userId: string, runId: string): Promise<CoachRunWithAgents>;
};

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
    code: 'COMBINED_COACH_PROPOSAL_RUN_FAILED',
    message:
      error instanceof Error
        ? error.message
        : 'Combined Coach proposal review failed',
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

export const createCombinedCoachProposalOrchestrator = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    now?: () => Date;
    strengthOrchestrator?: StrengthCoachOrchestrator;
    nutritionOrchestrator?: NutritionCoachOrchestrator;
    safetyOrchestrator?: SafetyRecoveryOrchestrator;
  } = {},
): CombinedCoachProposalOrchestrator => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const strengthOrchestrator =
    options.strengthOrchestrator ??
    createStrengthCoachOrchestrator(db, { repositories, now });
  const nutritionOrchestrator =
    options.nutritionOrchestrator ??
    createNutritionCoachOrchestrator(db, { repositories, now });
  const safetyOrchestrator =
    options.safetyOrchestrator ??
    createSafetyRecoveryOrchestrator(db, { repositories, now });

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
    input: StartCombinedCoachProposalRunInput = {},
  ): Promise<CoachRunWithAgents> => {
    if (input.idempotencyKey) {
      const existing = await repositories.coachRuns.findByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (existing) return getRun(userId, existing.id);
    }

    const requestData = {
      requestType: 'combined_proposal_review',
      ...(input.requestedSessionId
        ? { requestedSessionId: input.requestedSessionId }
        : {}),
      ...(input.strengthHistoryLimit === undefined
        ? {}
        : { strengthHistoryLimit: input.strengthHistoryLimit }),
      ...(input.nutritionLookbackDays === undefined
        ? {}
        : { nutritionLookbackDays: input.nutritionLookbackDays }),
      ...(input.safetyLookbackDays === undefined
        ? {}
        : { safetyLookbackDays: input.safetyLookbackDays }),
    };
    let run = await repositories.coachRuns.createRun({
      userId,
      domain: 'combined',
      requestType: 'combined_proposal_review',
      ...(input.idempotencyKey
        ? { idempotencyKey: input.idempotencyKey }
        : {}),
      requestData,
      policyVersions: {
        finalGuardrail: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
      },
      requestedAt: now(),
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
      const childKey = (domain: string): string =>
        `combined-proposal:${run.id}:${domain}`;
      const [strength, nutrition, safety] = await Promise.all([
        strengthOrchestrator.startRun(userId, {
          requestType: 'next_workout_proposal',
          ...(input.requestedSessionId
            ? { requestedSessionId: input.requestedSessionId }
            : {}),
          ...(input.strengthHistoryLimit === undefined
            ? {}
            : { historyLimit: input.strengthHistoryLimit }),
          idempotencyKey: childKey('strength'),
        }),
        nutritionOrchestrator.startRun(userId, {
          requestType: 'nutrition_target_proposal',
          ...(input.nutritionLookbackDays === undefined
            ? {}
            : { lookbackDays: input.nutritionLookbackDays }),
          idempotencyKey: childKey('nutrition'),
        }),
        safetyOrchestrator.startRun(userId, {
          ...(input.safetyLookbackDays === undefined
            ? {}
            : { lookbackDays: input.safetyLookbackDays }),
          idempotencyKey: childKey('safety'),
        }),
      ]);

      const contextSnapshot = {
        schemaVersion: 1,
        generatedAt: now().toISOString(),
        childRuns: {
          strength: { id: strength.run.id, status: strength.run.status },
          nutrition: { id: nutrition.run.id, status: nutrition.run.status },
          safety: { id: safety.run.id, status: safety.run.status },
        },
      };
      run = await repositories.coachRuns.updateRun({
        id: run.id,
        userId,
        status: 'running',
        contextSnapshot,
        updatedAt: now(),
      });

      const agentRun = await repositories.coachRuns.createAgentRun({
        coachRunId: run.id,
        userId,
        sequence: 1,
        agentName: 'combined-coach-proposal-guardrail',
        status: 'running',
        policyVersion: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
        inputSnapshot: contextSnapshot,
        startedAt: now(),
      });

      try {
        const review = evaluateCombinedCoachProposal({
          strength,
          nutrition,
          safety,
        });
        await repositories.coachRuns.updateAgentRun({
          id: agentRun.id,
          userId,
          status: 'completed',
          output: toJsonRecord(review),
          completedAt: now(),
          updatedAt: now(),
        });

        const rejected =
          review.status === 'blocked' || review.status === 'needs_input';
        const childRunIds = {
          strength: strength.run.id,
          nutrition: nutrition.run.id,
          safety: safety.run.id,
        };
        await transitionRun(rejected ? 'rejected' : 'completed', {
          result: toJsonRecord(
            rejected
              ? {
                  kind: 'combined-coach-proposal-run-rejected',
                  reason:
                    review.status === 'blocked'
                      ? 'combined_coach_proposal_blocked'
                      : 'combined_coach_proposal_input_required',
                  review,
                  childRunIds,
                }
              : {
                  kind: 'combined-coach-proposal-review',
                  review,
                  childRunIds,
                },
          ),
          completedAt: now(),
        });
        return getRun(userId, run.id);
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
