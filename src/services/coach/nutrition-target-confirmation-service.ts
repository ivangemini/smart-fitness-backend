import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
  type NutritionTargetProposal,
} from '../../modules/coach/workers/nutrition-target-proposal.worker.js';
import { validateNutritionTargetProposal } from '../../modules/coach/workers/nutrition-target-guardrail.worker.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import { createSyncService, type SyncService } from '../sync/index.js';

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

const persistedProposalSchema = z.object({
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

const persistedResultSchema = z
  .object({
    kind: z.literal('nutrition-target-proposal'),
    proposal: persistedProposalSchema,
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
    applied: z.boolean(),
    appliedAt: z.string().datetime().optional(),
    appliedRevision: z.number().int().nonnegative().optional(),
    confirmationIdempotencyKey: z.string().optional(),
  })
  .passthrough();

type PersistedProposalResult = z.infer<typeof persistedResultSchema>;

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

const targetsEqual = (
  left: NutritionTargetProposal['currentTargets'],
  right: NutritionTargetProposal['currentTargets'],
): boolean =>
  left.calories === right.calories &&
  left.protein === right.protein &&
  left.carbs === right.carbs &&
  left.fats === right.fats;

const rowTargets = (row: {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}): NutritionTargetProposal['currentTargets'] => ({
  calories: row.calories,
  protein: row.proteinGrams,
  carbs: row.carbsGrams,
  fats: row.fatGrams,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const recoveredOperationMatches = (
  operation: SyncOperationRow,
  result: PersistedProposalResult,
): boolean => {
  const payload = operation.payload;
  if (
    operation.status !== 'applied' ||
    operation.operationType !== 'upsert' ||
    operation.entityType !== 'nutritionTargets' ||
    operation.entityId !== result.targetId ||
    operation.baseRevision === null ||
    toSafeRevision(operation.baseRevision) !== result.targetRevision ||
    !isRecord(payload)
  ) {
    return false;
  }

  const proposed = result.proposal.proposedTargets;
  return (
    payload.id === result.targetId &&
    payload.calories === proposed.calories &&
    payload.protein === proposed.protein &&
    payload.carbs === proposed.carbs &&
    payload.fats === proposed.fats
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
    appliedAt: Date,
    appliedRevision: number,
    confirmationIdempotencyKey: string,
  ): Promise<CoachRunWithAgents> => {
    const result = persistedResultSchema.parse(runWithAgents.run.result);
    await repositories.coachRuns.updateRun({
      id: runWithAgents.run.id,
      userId: runWithAgents.run.userId,
      status: 'completed',
      result: {
        ...result,
        applied: true,
        appliedAt: appliedAt.toISOString(),
        appliedRevision,
        confirmationIdempotencyKey,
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
      run.requestType !== 'nutrition_target_proposal' ||
      run.status !== 'completed'
    ) {
      throw new AppError(
        409,
        'COACH_PROPOSAL_NOT_CONFIRMABLE',
        'Coach run is not a completed nutrition target proposal',
      );
    }

    const result = persistedResultSchema.parse(run.result);
    if (result.applied) {
      return runWithAgents;
    }

    const confirmationKey = createConfirmationKey(input.runId, input.idempotencyKey);
    const existingOperation = await repositories.sync.findOperationByIdempotencyKey(
      input.userId,
      confirmationKey,
    );
    if (existingOperation) {
      if (!recoveredOperationMatches(existingOperation, result)) {
        throw new AppError(
          409,
          'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
          'Confirmation idempotency key is already associated with another operation',
        );
      }
      return markApplied(
        runWithAgents,
        existingOperation.appliedAt ?? now(),
        toSafeRevision(existingOperation.revision),
        confirmationKey,
      );
    }

    const currentTarget = await repositories.nutritionTargets.getById(result.targetId);
    if (!currentTarget || currentTarget.userId !== input.userId || currentTarget.deletedAt) {
      throw new AppError(
        409,
        'COACH_TARGET_UNAVAILABLE',
        'The nutrition target is no longer available',
      );
    }

    const currentRevision = toSafeRevision(currentTarget.revision);
    if (
      currentRevision !== result.targetRevision ||
      !targetsEqual(rowTargets(currentTarget), result.proposal.currentTargets)
    ) {
      throw new AppError(
        409,
        'COACH_TARGET_STALE',
        'The nutrition target changed after this proposal was generated',
        {
          proposalRevision: result.targetRevision,
          currentRevision,
        },
      );
    }

    const proposal = result.proposal as NutritionTargetProposal;
    const guardrail = validateNutritionTargetProposal(proposal);
    if (guardrail.status !== 'valid') {
      throw new AppError(
        409,
        'COACH_PROPOSAL_REVALIDATION_FAILED',
        'The nutrition target proposal no longer passes deterministic guardrails',
        { issues: guardrail.issues },
      );
    }

    if (!proposal.changed) {
      return markApplied(runWithAgents, now(), currentRevision, confirmationKey);
    }

    const timestamp = now();
    const serverRevision = await repositories.sync.getLatestRevisionValue(input.userId);
    const syncResult = await syncService.push(input.userId, {
      deviceId: input.deviceId,
      clientRevision: serverRevision,
      operations: [
        {
          entityType: 'nutritionTargets',
          entityId: result.targetId,
          operationType: 'upsert',
          baseRevision: result.targetRevision,
          idempotencyKey: confirmationKey,
          payload: {
            schemaVersion: 1,
            id: result.targetId,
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
      new Date(operation.appliedAt),
      operation.revision,
      confirmationKey,
    );
  };

  return { confirm };
};
