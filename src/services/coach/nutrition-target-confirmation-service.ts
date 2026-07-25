import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  NUTRITION_AGENT_NAME,
  nutritionAgentContextSchema,
  nutritionAgentOutputSchema,
  type NutritionAgentContext,
  type NutritionAgentOutput,
} from '../../modules/coach/agents/index.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
  validateNutritionStrategyProposal,
} from '../../modules/coach/workers/nutrition-strategy-guardrail.worker.js';
import {
  NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
  type NutritionTargetProposal,
} from '../../modules/coach/workers/nutrition-target-proposal.worker.js';
import { validateNutritionTargetProposal } from '../../modules/coach/workers/nutrition-target-guardrail.worker.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import { createSyncService, type SyncService } from '../sync/index.js';
import {
  buildNutritionAppliedChangeSummary,
  type NutritionAppliedChangeSummary,
} from './nutrition-applied-change-summary.js';

const targetSchema = z.object({
  calories: z.number().int().positive(),
  protein: z.number().int().nonnegative(),
  carbs: z.number().int().nonnegative(),
  fats: z.number().int().nonnegative(),
});

const changesSchema = z.object({
  calories: z.number().finite(),
  protein: z.number().finite(),
  carbs: z.number().finite(),
  fats: z.number().finite(),
});

const appliedMetadataSchema = {
  applied: z.boolean(),
  appliedAt: z.string().datetime().optional(),
  appliedRevision: z.number().int().nonnegative().optional(),
  confirmationIdempotencyKey: z.string().optional(),
};

const persistedTargetProposalSchema = z.object({
  policyVersion: z.literal(NUTRITION_TARGET_PROPOSAL_POLICY_VERSION),
  proposalType: z.literal('macro_reconciliation'),
  currentTargets: targetSchema,
  proposedTargets: targetSchema,
  changes: changesSchema,
  currentMacroCalories: z.number().finite().nonnegative(),
  proposedMacroCalories: z.number().finite().nonnegative(),
  calorieMathMismatchBefore: z.number().finite(),
  calorieMathMismatchAfter: z.number().finite(),
  changed: z.boolean(),
  reason: z.enum(['already_consistent', 'macro_calorie_mismatch']),
  requiresConfirmation: z.literal(true),
});

const persistedTargetResultSchema = z
  .object({
    kind: z.literal('nutrition-target-proposal'),
    proposal: persistedTargetProposalSchema,
    guardrail: z
      .object({
        status: z.literal('valid'),
        requiresConfirmation: z.literal(true),
        approvedForAutomaticApply: z.literal(false),
      })
      .passthrough(),
    targetId: z.string().uuid(),
    targetRevision: z.number().int().nonnegative(),
    requiresConfirmation: z.literal(true),
    ...appliedMetadataSchema,
  })
  .passthrough();

const persistedStrategyResultSchema = z
  .object({
    kind: z.literal('nutrition-strategy-proposal'),
    proposal: nutritionAgentOutputSchema,
    guardrail: z
      .object({
        policyVersion: z.literal(NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION),
        status: z.literal('valid'),
        requiresConfirmation: z.literal(true),
        approvedForAutomaticApply: z.literal(false),
      })
      .passthrough(),
    requiresConfirmation: z.literal(true),
    ...appliedMetadataSchema,
  })
  .passthrough();

const persistedNutritionContextSchema = z
  .object({
    schemaVersion: z.literal(2),
    target: z
      .object({
        id: z.string().uuid(),
        revision: z.number().int().nonnegative(),
        calories: z.number().int().positive(),
        protein: z.number().int().nonnegative(),
        carbs: z.number().int().nonnegative(),
        fats: z.number().int().nonnegative(),
      })
      .passthrough()
      .nullable(),
  })
  .passthrough();

type PersistedTargetResult = z.infer<typeof persistedTargetResultSchema>;
type PersistedStrategyResult = z.infer<typeof persistedStrategyResultSchema>;
type PersistedProposalResult = PersistedTargetResult | PersistedStrategyResult;
type NutritionTargets = z.infer<typeof targetSchema>;

type ConfirmableProposal = {
  result: PersistedProposalResult;
  targetId: string;
  targetRevision: number;
  currentTargets: NutritionTargets;
  proposedTargets: NutritionTargets;
  changeSummary: NutritionAppliedChangeSummary;
  changed: boolean;
  revalidate(): void;
};

export type ConfirmNutritionTargetInput = {
  runId: string;
  userId: string;
  deviceId: string;
  idempotencyKey: string;
};

export type NutritionTargetConfirmationService = {
  confirm(input: ConfirmNutritionTargetInput): Promise<CoachRunWithAgents>;
};

const toSafeRevision = (value: bigint): number => {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(
      500,
      'COACH_INVALID_TARGET_REVISION',
      'Nutrition target revision cannot be represented safely',
    );
  }
  return revision;
};

const targetsEqual = (left: NutritionTargets, right: NutritionTargets): boolean =>
  left.calories === right.calories &&
  left.protein === right.protein &&
  left.carbs === right.carbs &&
  left.fats === right.fats;

const rowTargets = (row: {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}): NutritionTargets => ({
  calories: row.calories,
  protein: row.proteinGrams,
  carbs: row.carbsGrams,
  fats: row.fatGrams,
});

const strategyTargets = (proposal: NutritionAgentOutput): NutritionTargets => ({
  calories: proposal.calorieTarget,
  protein: proposal.macros.protein,
  carbs: proposal.macros.carbs,
  fats: proposal.macros.fats,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parsePersistedResult = (runWithAgents: CoachRunWithAgents): PersistedProposalResult => {
  const { run } = runWithAgents;
  if (run.requestType === 'nutrition_target_proposal') {
    return persistedTargetResultSchema.parse(run.result);
  }
  if (run.requestType === 'nutrition_strategy_proposal') {
    return persistedStrategyResultSchema.parse(run.result);
  }
  throw new AppError(
    409,
    'COACH_PROPOSAL_NOT_CONFIRMABLE',
    'Coach run is not a confirmable nutrition proposal',
  );
};

const getStrategyAgentContext = (runWithAgents: CoachRunWithAgents): NutritionAgentContext => {
  const agentRun = runWithAgents.agentRuns.find(
    (item) => item.agentName === NUTRITION_AGENT_NAME && item.status === 'completed',
  );
  if (!agentRun) {
    throw new AppError(
      409,
      'COACH_STRATEGY_CONTEXT_UNAVAILABLE',
      'The persisted Nutrition Strategy context is unavailable',
    );
  }
  return nutritionAgentContextSchema.parse(agentRun.inputSnapshot);
};

const resolveConfirmableProposal = (
  runWithAgents: CoachRunWithAgents,
  result: PersistedProposalResult,
): ConfirmableProposal => {
  if (result.kind === 'nutrition-target-proposal') {
    const proposal = result.proposal as NutritionTargetProposal;
    return {
      result,
      targetId: result.targetId,
      targetRevision: result.targetRevision,
      currentTargets: proposal.currentTargets,
      proposedTargets: proposal.proposedTargets,
      changeSummary: buildNutritionAppliedChangeSummary({
        result,
        before: proposal.currentTargets,
        after: proposal.proposedTargets,
      }),
      changed: proposal.changed,
      revalidate: () => {
        const guardrail = validateNutritionTargetProposal(proposal);
        if (guardrail.status !== 'valid') {
          throw new AppError(
            409,
            'COACH_PROPOSAL_REVALIDATION_FAILED',
            'The nutrition target proposal no longer passes deterministic guardrails',
            { issues: guardrail.issues },
          );
        }
      },
    };
  }

  const contextSnapshot = persistedNutritionContextSchema.parse(
    runWithAgents.run.contextSnapshot,
  );
  if (!contextSnapshot.target) {
    throw new AppError(
      409,
      'COACH_TARGET_UNAVAILABLE',
      'An active nutrition target is required to apply this strategy',
    );
  }

  const agentContext = getStrategyAgentContext(runWithAgents);
  const currentTargets: NutritionTargets = {
    calories: contextSnapshot.target.calories,
    protein: contextSnapshot.target.protein,
    carbs: contextSnapshot.target.carbs,
    fats: contextSnapshot.target.fats,
  };
  if (!agentContext.currentTarget || !targetsEqual(agentContext.currentTarget, currentTargets)) {
    throw new AppError(
      409,
      'COACH_STRATEGY_CONTEXT_MISMATCH',
      'The persisted Nutrition Strategy target context is inconsistent',
    );
  }

  const proposedTargets = strategyTargets(result.proposal);
  return {
    result,
    targetId: contextSnapshot.target.id,
    targetRevision: contextSnapshot.target.revision,
    currentTargets,
    proposedTargets,
    changeSummary: buildNutritionAppliedChangeSummary({
      result,
      before: currentTargets,
      after: proposedTargets,
    }),
    changed: !targetsEqual(currentTargets, proposedTargets),
    revalidate: () => {
      const guardrail = validateNutritionStrategyProposal(agentContext, result.proposal);
      if (guardrail.status !== 'valid') {
        throw new AppError(
          409,
          'COACH_PROPOSAL_REVALIDATION_FAILED',
          'The Nutrition Strategy proposal no longer passes deterministic guardrails',
          { issues: guardrail.issues },
        );
      }
    },
  };
};

const recoveredOperationMatches = (
  operation: SyncOperationRow,
  proposal: ConfirmableProposal,
): boolean => {
  const payload = operation.payload;
  if (
    operation.status !== 'applied' ||
    operation.operationType !== 'upsert' ||
    operation.entityType !== 'nutritionTargets' ||
    operation.entityId !== proposal.targetId ||
    operation.baseRevision === null ||
    toSafeRevision(operation.baseRevision) !== proposal.targetRevision ||
    !isRecord(payload)
  ) {
    return false;
  }

  return (
    payload.id === proposal.targetId &&
    payload.calories === proposal.proposedTargets.calories &&
    payload.protein === proposal.proposedTargets.protein &&
    payload.carbs === proposal.proposedTargets.carbs &&
    payload.fats === proposal.proposedTargets.fats
  );
};

const createConfirmationKey = (runId: string, idempotencyKey: string): string =>
  `coach-confirm:${runId}:${idempotencyKey}`;

export const createNutritionTargetConfirmationService = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    syncService?: SyncService;
    now?: () => Date;
  } = {},
): NutritionTargetConfirmationService => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const syncService = options.syncService ?? createSyncService(db);
  const now = options.now ?? (() => new Date());

  const loadRun = async (userId: string, runId: string): Promise<CoachRunWithAgents> => {
    const run = await repositories.coachRuns.getWithAgents(runId, userId);
    if (!run) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }
    return run;
  };

  const markApplied = async (
    runWithAgents: CoachRunWithAgents,
    proposal: ConfirmableProposal,
    appliedAt: Date,
    appliedRevision: number,
    confirmationIdempotencyKey: string,
  ): Promise<CoachRunWithAgents> => {
    await repositories.coachRuns.updateRun({
      id: runWithAgents.run.id,
      userId: runWithAgents.run.userId,
      status: 'completed',
      result: {
        ...proposal.result,
        applied: true,
        appliedAt: appliedAt.toISOString(),
        appliedRevision,
        confirmationIdempotencyKey,
        changeSummary: proposal.changeSummary,
      },
      updatedAt: appliedAt,
    });
    return loadRun(runWithAgents.run.userId, runWithAgents.run.id);
  };

  const confirm = async (input: ConfirmNutritionTargetInput): Promise<CoachRunWithAgents> => {
    const runWithAgents = await loadRun(input.userId, input.runId);
    const { run } = runWithAgents;
    if (
      run.domain !== 'nutrition' ||
      (run.requestType !== 'nutrition_target_proposal' &&
        run.requestType !== 'nutrition_strategy_proposal') ||
      run.status !== 'completed'
    ) {
      throw new AppError(
        409,
        'COACH_PROPOSAL_NOT_CONFIRMABLE',
        'Coach run is not a completed confirmable nutrition proposal',
      );
    }

    const result = parsePersistedResult(runWithAgents);
    if (result.applied) return runWithAgents;

    const proposal = resolveConfirmableProposal(runWithAgents, result);
    const confirmationKey = createConfirmationKey(input.runId, input.idempotencyKey);
    const existingOperation = await repositories.sync.findOperationByIdempotencyKey(
      input.userId,
      confirmationKey,
    );
    if (existingOperation) {
      if (!recoveredOperationMatches(existingOperation, proposal)) {
        throw new AppError(
          409,
          'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
          'Confirmation idempotency key is already associated with another operation',
        );
      }
      return markApplied(
        runWithAgents,
        proposal,
        existingOperation.appliedAt ?? now(),
        toSafeRevision(existingOperation.revision),
        confirmationKey,
      );
    }

    const currentTarget = await repositories.nutritionTargets.getById(proposal.targetId);
    if (!currentTarget || currentTarget.userId !== input.userId || currentTarget.deletedAt) {
      throw new AppError(
        409,
        'COACH_TARGET_UNAVAILABLE',
        'The nutrition target is no longer available',
      );
    }

    const currentRevision = toSafeRevision(currentTarget.revision);
    if (
      currentRevision !== proposal.targetRevision ||
      !targetsEqual(rowTargets(currentTarget), proposal.currentTargets)
    ) {
      throw new AppError(
        409,
        'COACH_TARGET_STALE',
        'The nutrition target changed after this proposal was generated',
        {
          proposalRevision: proposal.targetRevision,
          currentRevision,
        },
      );
    }

    proposal.revalidate();

    if (!proposal.changed) {
      return markApplied(
        runWithAgents,
        proposal,
        now(),
        currentRevision,
        confirmationKey,
      );
    }

    const timestamp = now();
    const serverRevision = await repositories.sync.getLatestRevisionValue(input.userId);
    const syncResult = await syncService.push(input.userId, {
      deviceId: input.deviceId,
      clientRevision: serverRevision,
      operations: [
        {
          entityType: 'nutritionTargets',
          entityId: proposal.targetId,
          operationType: 'upsert',
          baseRevision: proposal.targetRevision,
          idempotencyKey: confirmationKey,
          payload: {
            schemaVersion: 1,
            id: proposal.targetId,
            calories: proposal.proposedTargets.calories,
            protein: proposal.proposedTargets.protein,
            carbs: proposal.proposedTargets.carbs,
            fats: proposal.proposedTargets.fats,
            ...(currentTarget.fiberGrams === null
              ? {}
              : { fiber: currentTarget.fiberGrams }),
            ...(currentTarget.waterMl === null ? {} : { waterMl: currentTarget.waterMl }),
            effectiveFrom: currentTarget.effectiveFrom.toISOString(),
            createdAt: currentTarget.createdAt.toISOString(),
            updatedAt: timestamp.toISOString(),
            deviceId: input.deviceId,
          },
        },
      ],
    });

    const operation = syncResult.appliedOperations.find(
      (item) => item.idempotencyKey === confirmationKey,
    );
    if (!operation || operation.status !== 'applied' || operation.appliedAt === null) {
      throw new AppError(
        409,
        'COACH_CONFIRMATION_SYNC_CONFLICT',
        'The proposal could not be applied because the target revision conflicted',
        { conflicts: syncResult.conflicts },
      );
    }

    return markApplied(
      runWithAgents,
      proposal,
      new Date(operation.appliedAt),
      operation.revision,
      confirmationKey,
    );
  };

  return { confirm };
};
