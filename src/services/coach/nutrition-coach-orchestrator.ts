import type { Database } from '../../db/client.js';
import { AppError, isAppError } from '../../lib/errors.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildNutritionAgentContext,
  createNutritionAgentDefinition,
  NUTRITION_AGENT_NAME,
  NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  NUTRITION_AGENT_PROMPT_VERSION,
  runStructuredSubagent,
  StructuredSubagentRejectedError,
  type NutritionAgentOutput,
  type StructuredModelClient,
  type StructuredSubagentResult,
} from '../../modules/coach/agents/index.js';
import {
  buildNutritionCoachContext,
  NUTRITION_CONTEXT_SCHEMA_VERSION,
} from '../../modules/coach/context/nutrition-context-builder.js';
import {
  calculateNutritionEnergyMetrics,
  NUTRITION_ENERGY_POLICY_VERSION,
} from '../../modules/coach/workers/nutrition-energy.worker.js';
import {
  evaluateNutritionAgentReadiness,
  NUTRITION_AGENT_READINESS_POLICY_VERSION,
} from '../../modules/coach/workers/nutrition-agent-readiness.worker.js';
import {
  calculateNutritionMetrics,
  NUTRITION_MATH_POLICY_VERSION,
  type NutritionTotals,
} from '../../modules/coach/workers/nutrition-math.worker.js';
import {
  NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
  validateNutritionStrategyProposal,
} from '../../modules/coach/workers/nutrition-strategy-guardrail.worker.js';
import {
  createNutritionTargetProposal,
  NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
  NutritionTargetProposalRejectedError,
  type NutritionTargetProposal,
} from '../../modules/coach/workers/nutrition-target-proposal.worker.js';
import {
  NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION,
  validateNutritionTargetProposal,
} from '../../modules/coach/workers/nutrition-target-guardrail.worker.js';
import type { CoachRunError, CoachRunStatus } from '../../schema/coach/index.js';

export type StartNutritionCoachRunInput = {
  requestType:
    | 'nutrition_review'
    | 'nutrition_target_proposal'
    | 'nutrition_strategy_proposal';
  lookbackDays?: number;
  idempotencyKey?: string;
};

export type NutritionCoachOrchestrator = {
  startRun(userId: string, input: StartNutritionCoachRunInput): Promise<CoachRunWithAgents>;
  getRun(userId: string, runId: string): Promise<CoachRunWithAgents>;
};

const NUTRITION_CONTEXT_POLICY_VERSION = `nutrition-context-v${NUTRITION_CONTEXT_SCHEMA_VERSION}`;

const toJsonRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
};

const toCoachRunError = (error: unknown): CoachRunError => {
  if (error instanceof NutritionTargetProposalRejectedError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }
  if (error instanceof StructuredSubagentRejectedError) {
    return {
      code: error.code,
      message: error.message,
      details: {
        agentName: error.agentName,
        attempts: error.attempts,
        issues: error.issues,
      },
    };
  }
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

const toNutritionTarget = (target: {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}): NutritionTotals => ({
  calories: target.calories,
  protein: target.protein,
  carbs: target.carbs,
  fats: target.fats,
});

export const createNutritionCoachOrchestrator = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    now?: () => Date;
    modelClient?: StructuredModelClient;
  } = {},
): NutritionCoachOrchestrator => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const modelClient = options.modelClient;

  const getRun = async (userId: string, runId: string): Promise<CoachRunWithAgents> => {
    const run = await repositories.coachRuns.getWithAgents(runId, userId);
    if (!run) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }
    return run;
  };

  const startRun = async (
    userId: string,
    input: StartNutritionCoachRunInput,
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
      context: NUTRITION_CONTEXT_POLICY_VERSION,
      math: NUTRITION_MATH_POLICY_VERSION,
      readiness: NUTRITION_AGENT_READINESS_POLICY_VERSION,
      energy: NUTRITION_ENERGY_POLICY_VERSION,
      strategyAgentSchema: NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
      strategyAgentPrompt: NUTRITION_AGENT_PROMPT_VERSION,
      strategyGuardrail: NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
      proposal: NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
      guardrail: NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION,
    };
    const requestData = {
      requestType: input.requestType,
      ...(input.lookbackDays === undefined ? {} : { lookbackDays: input.lookbackDays }),
    };
    let run = await repositories.coachRuns.createRun({
      userId,
      domain: 'nutrition',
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

    const executeAgent = async <T>(
      inputSnapshot: Record<string, unknown>,
      definition: {
        name: string;
        policyVersion: string;
        execute(): T | Promise<T>;
        classifyError?(error: unknown): 'rejected' | 'failed';
      },
    ): Promise<T> => {
      sequence += 1;
      const agentRun = await repositories.coachRuns.createAgentRun({
        coachRunId: run.id,
        userId,
        sequence,
        agentName: definition.name,
        status: 'running',
        policyVersion: definition.policyVersion,
        inputSnapshot,
        startedAt: now(),
      });

      try {
        const output = await definition.execute();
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
          status: definition.classifyError?.(error) ?? 'failed',
          error: toCoachRunError(error),
          completedAt: now(),
          updatedAt: now(),
        });
        throw error;
      }
    };

    try {
      await transitionRun('running', { startedAt: now() });
      const context = await buildNutritionCoachContext(
        repositories.nutritionContext,
        {
          userId,
          ...(input.lookbackDays === undefined ? {} : { lookbackDays: input.lookbackDays }),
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

      const metrics = await executeAgent(
        {
          entryCount: context.entries.length,
          lookbackDays: context.period.lookbackDays,
          targetAvailable: Boolean(context.target),
          latestWeightAvailable: Boolean(context.latestWeight),
        },
        {
          name: 'nutrition-math',
          policyVersion: NUTRITION_MATH_POLICY_VERSION,
          execute: () => calculateNutritionMetrics(context),
        },
      );

      if (metrics.dataCompleteness.status === 'insufficient') {
        await transitionRun('rejected', {
          result: toJsonRecord({
            kind: 'nutrition-run-rejected',
            metrics,
            reason: 'insufficient_logged_days',
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      const agentReadiness = await executeAgent(
        {
          profileAvailable: Boolean(context.fitnessProfile),
          profileRevision: context.fitnessProfile?.revision ?? null,
          latestWeightAvailable: Boolean(context.latestWeight),
          trackedDays: metrics.dataCompleteness.trackedDays,
        },
        {
          name: 'nutrition-agent-readiness',
          policyVersion: NUTRITION_AGENT_READINESS_POLICY_VERSION,
          execute: () => evaluateNutritionAgentReadiness(context, metrics),
        },
      );
      const energyMetrics =
        agentReadiness.status === 'ready'
          ? await executeAgent(
              {
                profileRevision: agentReadiness.profileRevision,
                ageYears: agentReadiness.ageYears,
                goal: context.fitnessProfile?.goal ?? null,
                activityLevel: context.fitnessProfile?.activityLevel ?? null,
                latestWeightMeasuredAt: context.latestWeight?.measuredAt ?? null,
              },
              {
                name: 'nutrition-energy',
                policyVersion: NUTRITION_ENERGY_POLICY_VERSION,
                execute: () => calculateNutritionEnergyMetrics(context, agentReadiness),
              },
            )
          : null;

      if (input.requestType === 'nutrition_review') {
        await transitionRun('completed', {
          result: toJsonRecord({
            kind: 'nutrition-review',
            metrics,
            agentReadiness,
            energyMetrics,
            targetAvailable: Boolean(context.target),
            latestWeightAvailable: Boolean(context.latestWeight),
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      if (input.requestType === 'nutrition_strategy_proposal') {
        if (agentReadiness.status !== 'ready' || !energyMetrics) {
          await transitionRun('rejected', {
            result: toJsonRecord({
              kind: 'nutrition-run-rejected',
              metrics,
              agentReadiness,
              energyMetrics,
              reason:
                agentReadiness.status === 'blocked'
                  ? 'nutrition_agent_context_blocked'
                  : 'nutrition_agent_needs_input',
            }),
            completedAt: now(),
          });
          return getRun(userId, run.id);
        }

        if (!modelClient) {
          await transitionRun('rejected', {
            result: toJsonRecord({
              kind: 'nutrition-run-rejected',
              metrics,
              agentReadiness,
              energyMetrics,
              reason: 'nutrition_model_provider_unavailable',
            }),
            completedAt: now(),
          });
          return getRun(userId, run.id);
        }

        const agentContext = buildNutritionAgentContext({
          context,
          metrics,
          readiness: agentReadiness,
          energy: energyMetrics,
        });

        let strategyAgentResult: StructuredSubagentResult<NutritionAgentOutput>;
        try {
          strategyAgentResult = await executeAgent(
            toJsonRecord(agentContext),
            {
              name: NUTRITION_AGENT_NAME,
              policyVersion: NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
              execute: () =>
                runStructuredSubagent({
                  client: modelClient,
                  context: toJsonRecord(agentContext),
                  definition: createNutritionAgentDefinition(agentContext),
                }),
              classifyError: (error) =>
                error instanceof StructuredSubagentRejectedError ? 'rejected' : 'failed',
            },
          );
        } catch (error) {
          if (!(error instanceof StructuredSubagentRejectedError)) {
            throw error;
          }
          await transitionRun('rejected', {
            result: toJsonRecord({
              kind: 'nutrition-run-rejected',
              metrics,
              agentReadiness,
              energyMetrics,
              reason: 'nutrition_strategy_invalid_after_retries',
              code: error.code,
              attempts: error.attempts,
              issues: error.issues,
            }),
            completedAt: now(),
          });
          return getRun(userId, run.id);
        }

        const strategyGuardrail = await executeAgent(
          {
            calorieTarget: strategyAgentResult.output.calorieTarget,
            macros: strategyAgentResult.output.macros,
            adjustmentCadenceDays: strategyAgentResult.output.adjustmentCadenceDays,
          },
          {
            name: 'nutrition-strategy-guardrail',
            policyVersion: NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
            execute: () =>
              validateNutritionStrategyProposal(agentContext, strategyAgentResult.output),
          },
        );
        const finalStatus: CoachRunStatus =
          strategyGuardrail.status === 'valid' ? 'completed' : 'rejected';

        await transitionRun(finalStatus, {
          result: toJsonRecord({
            kind: 'nutrition-strategy-proposal',
            metrics,
            agentReadiness,
            energyMetrics,
            proposal: strategyAgentResult.output,
            guardrail: strategyGuardrail,
            model: {
              provider: strategyAgentResult.provider,
              model: strategyAgentResult.model,
              attempts: strategyAgentResult.attempts,
              latencyMs: strategyAgentResult.latencyMs,
              ...(strategyAgentResult.usage ? { usage: strategyAgentResult.usage } : {}),
            },
            requiresConfirmation: true,
            applied: false,
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      if (!context.target) {
        await transitionRun('rejected', {
          result: toJsonRecord({
            kind: 'nutrition-run-rejected',
            metrics,
            agentReadiness,
            energyMetrics,
            reason: 'nutrition_target_unavailable',
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      const currentTargets = toNutritionTarget(context.target);
      let proposal: NutritionTargetProposal;
      try {
        proposal = await executeAgent(
          {
            currentTargets,
            targetId: context.target.id,
            targetRevision: context.target.revision,
          },
          {
            name: 'nutrition-target-proposal',
            policyVersion: NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
            execute: () => createNutritionTargetProposal(currentTargets),
            classifyError: (error) =>
              error instanceof NutritionTargetProposalRejectedError ? 'rejected' : 'failed',
          },
        );
      } catch (error) {
        if (!(error instanceof NutritionTargetProposalRejectedError)) {
          throw error;
        }
        await transitionRun('rejected', {
          result: toJsonRecord({
            kind: 'nutrition-run-rejected',
            metrics,
            agentReadiness,
            energyMetrics,
            reason: 'nutrition_target_unreconcilable',
            code: error.code,
            details: error.details,
          }),
          completedAt: now(),
        });
        return getRun(userId, run.id);
      }

      const guardrail = await executeAgent(
        {
          currentTargets: proposal.currentTargets,
          proposedTargets: proposal.proposedTargets,
          changed: proposal.changed,
        },
        {
          name: 'nutrition-target-guardrail',
          policyVersion: NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION,
          execute: () => validateNutritionTargetProposal(proposal),
        },
      );
      const finalStatus: CoachRunStatus = guardrail.status === 'valid' ? 'completed' : 'rejected';

      await transitionRun(finalStatus, {
        result: toJsonRecord({
          kind: 'nutrition-target-proposal',
          metrics,
          agentReadiness,
          energyMetrics,
          proposal,
          guardrail,
          targetId: context.target.id,
          targetRevision: context.target.revision,
          requiresConfirmation: true,
          applied: false,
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
