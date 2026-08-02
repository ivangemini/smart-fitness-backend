import { createHash } from 'node:crypto';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
  COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
  evaluateCombinedCoachProposal,
  isSupportedCombinedCoachProposalPolicyVersion,
  type CombinedCoachProposalReview,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import { createSyncService, type SyncService } from '../sync/index.js';
import type { CoachApplicationProvenance } from './application-provenance.js';
import {
  buildCombinedEffectiveStrengthTemplatePayload,
  combinedEffectiveStrengthRecoveredOperationMatches,
} from './combined-effective-strength-template.js';
import {
  buildCombinedStrengthAppliedChangeSummary,
  type CombinedStrengthAppliedChangeSummary,
} from './combined-strength-applied-change-summary.js';
import {
  buildCombinedStrengthApplicationProvenance,
  readRecoveredCombinedStrengthSourceRevision,
  resolveCurrentCombinedStrengthSourceRevision,
} from './combined-strength-source-provenance.js';

export type ConfirmCombinedEffectiveStrengthInput = {
  runId: string;
  userId: string;
  deviceId: string;
  idempotencyKey: string;
};

export type CombinedEffectiveStrengthConfirmationService = {
  confirm(
    input: ConfirmCombinedEffectiveStrengthInput,
  ): Promise<CoachRunWithAgents>;
};

type ConfirmationMetadata = {
  applied: true;
  appliedAt: string;
  appliedRevision: number;
  confirmationIdempotencyKey: string;
  templateId: string;
  policyVersion: typeof COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION;
  changeSummary: CombinedStrengthAppliedChangeSummary;
  provenance?: CoachApplicationProvenance;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(
      409,
      'COACH_COMBINED_CONTRACT_INVALID',
      `Combined proposal is missing ${field}`,
    );
  }
  return value.trim();
};

const createStableUuid = (value: string): string => {
  const bytes = createHash('sha256').update(value).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

const toSafeRevision = (value: bigint): number => {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(
      500,
      'COACH_INVALID_TEMPLATE_REVISION',
      'Workout template revision cannot be represented safely',
    );
  }
  return revision;
};

const createTemplateId = (runId: string): string =>
  createStableUuid(`coach-combined-effective-strength-template:${runId}`);

const createConfirmationKey = (runId: string, idempotencyKey: string): string =>
  `coach-combined-strength-confirm:${runId}:${idempotencyKey}`;

const readParentContract = (runWithAgents: CoachRunWithAgents) => {
  const { run } = runWithAgents;
  if (
    run.domain !== 'combined' ||
    run.requestType !== 'combined_proposal_review' ||
    run.status !== 'completed' ||
    !isRecord(run.result) ||
    run.result.kind !== 'combined-coach-proposal-review' ||
    !isRecord(run.result.review) ||
    !isSupportedCombinedCoachProposalPolicyVersion(
      run.result.review.policyVersion,
    ) ||
    !isRecord(run.result.childRunIds)
  ) {
    throw new AppError(
      409,
      'COACH_PROPOSAL_NOT_CONFIRMABLE',
      'Coach run is not a completed supported Combined proposal',
    );
  }
  const applications = run.result.applications;
  if (applications !== undefined && !isRecord(applications)) {
    throw new AppError(
      409,
      'COACH_COMBINED_CONTRACT_INVALID',
      'Combined proposal application metadata is invalid',
    );
  }
  return {
    result: run.result,
    applications: applications ?? {},
    childRunIds: {
      strength: readString(
        run.result.childRunIds.strength,
        'strength child run id',
      ),
      nutrition: readString(
        run.result.childRunIds.nutrition,
        'nutrition child run id',
      ),
      safety: readString(run.result.childRunIds.safety, 'Safety child run id'),
    },
  };
};

const assertConfirmableReview = (review: CombinedCoachProposalReview): void => {
  const effective = review.effectiveStrength;
  if (
    review.policyVersion !== COMBINED_COACH_PROPOSAL_POLICY_VERSION ||
    (review.status !== 'ready' && review.status !== 'modify') ||
    effective.policyVersion !== COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION ||
    (effective.status !== 'ready' && effective.status !== 'modify') ||
    effective.sourceSessionId === null ||
    effective.sets.length === 0 ||
    effective.effectiveTonnage === null ||
    effective.unresolvedMovementPatterns.length > 0 ||
    effective.requiresExplicitConfirmation !== true ||
    effective.automaticApplication !== false ||
    review.requiresExplicitConfirmation !== true ||
    review.automaticApplication !== false
  ) {
    throw new AppError(
      409,
      'COACH_COMBINED_EFFECTIVE_STRENGTH_UNAVAILABLE',
      'The Combined effective Strength plan cannot be confirmed',
      {
        status: review.status,
        effectiveStatus: effective.status,
        unresolvedMovementPatterns: effective.unresolvedMovementPatterns,
      },
    );
  }
};

export const createCombinedEffectiveStrengthConfirmationService = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    syncService?: SyncService;
    now?: () => Date;
  } = {},
): CombinedEffectiveStrengthConfirmationService => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const syncService = options.syncService ?? createSyncService(db);
  const now = options.now ?? (() => new Date());

  const loadRun = async (
    userId: string,
    runId: string,
  ): Promise<CoachRunWithAgents> => {
    const run = await repositories.coachRuns.getWithAgents(runId, userId);
    if (!run) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }
    return run;
  };

  const markApplied = async (input: {
    parent: CoachRunWithAgents;
    result: Record<string, unknown>;
    applications: Record<string, unknown>;
    metadata: ConfirmationMetadata;
  }): Promise<CoachRunWithAgents> => {
    await repositories.coachRuns.updateRun({
      id: input.parent.run.id,
      userId: input.parent.run.userId,
      status: 'completed',
      result: {
        ...input.result,
        applications: {
          ...input.applications,
          effectiveStrength: input.metadata,
        },
      },
      updatedAt: new Date(input.metadata.appliedAt),
    });
    return loadRun(input.parent.run.userId, input.parent.run.id);
  };

  const confirm = async (
    input: ConfirmCombinedEffectiveStrengthInput,
  ): Promise<CoachRunWithAgents> => {
    const parent = await loadRun(input.userId, input.runId);
    const contract = readParentContract(parent);
    const applied = contract.applications.effectiveStrength;
    if (isRecord(applied) && applied.applied === true) return parent;

    const [strength, nutrition, safety] = await Promise.all([
      loadRun(input.userId, contract.childRunIds.strength),
      loadRun(input.userId, contract.childRunIds.nutrition),
      loadRun(input.userId, contract.childRunIds.safety),
    ]);
    const review = evaluateCombinedCoachProposal({
      strength,
      nutrition,
      safety,
    });
    assertConfirmableReview(review);
    const sourceSessionId = review.effectiveStrength.sourceSessionId;
    if (!sourceSessionId) {
      throw new AppError(
        409,
        'COACH_COMBINED_EFFECTIVE_STRENGTH_UNAVAILABLE',
        'Effective Strength source session is unavailable',
      );
    }

    const templateId = createTemplateId(parent.run.id);
    const confirmationKey = createConfirmationKey(
      parent.run.id,
      input.idempotencyKey,
    );
    const existingOperation =
      await repositories.sync.findOperationByIdempotencyKey(
        input.userId,
        confirmationKey,
      );
    if (existingOperation) {
      if (
        !combinedEffectiveStrengthRecoveredOperationMatches({
          operation: existingOperation,
          templateId,
          parentRunId: parent.run.id,
          review,
        })
      ) {
        throw new AppError(
          409,
          'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
          'Confirmation idempotency key is already associated with another operation',
        );
      }
      const appliedRevision = toSafeRevision(existingOperation.revision);
      const sourceSessionRevision = readRecoveredCombinedStrengthSourceRevision(
        existingOperation,
        strength,
        sourceSessionId,
      );
      const changeSummary = buildCombinedStrengthAppliedChangeSummary({
        strength,
        review,
        sourceSessionId,
        ...(sourceSessionRevision === undefined
          ? {}
          : { sourceSessionRevision }),
      });
      return markApplied({
        parent,
        result: contract.result,
        applications: contract.applications,
        metadata: {
          applied: true,
          appliedAt: (existingOperation.appliedAt ?? now()).toISOString(),
          appliedRevision,
          confirmationIdempotencyKey: confirmationKey,
          templateId,
          policyVersion: COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
          changeSummary,
          ...(sourceSessionRevision === undefined
            ? {}
            : {
                provenance: buildCombinedStrengthApplicationProvenance({
                  sourceSessionId,
                  sourceSessionRevision,
                  templateId,
                  appliedRevision,
                }),
              }),
        },
      });
    }

    const sourceSessionRevision =
      await resolveCurrentCombinedStrengthSourceRevision({
        repositories,
        userId: input.userId,
        strength,
        sourceSessionId,
      });
    const existingTemplate =
      await repositories.workoutTemplates.getById(templateId);
    if (existingTemplate) {
      throw new AppError(
        409,
        'COACH_TEMPLATE_ID_CONFLICT',
        'The generated workout template id is already in use',
      );
    }

    const timestamp = now();
    const payload = buildCombinedEffectiveStrengthTemplatePayload({
      parentRunId: parent.run.id,
      templateId,
      review,
      sourceSessionRevision,
      deviceId: input.deviceId,
      timestamp,
    });
    const serverRevision = await repositories.sync.getLatestRevisionValue(
      input.userId,
    );
    const syncResult = await syncService.push(input.userId, {
      deviceId: input.deviceId,
      clientRevision: serverRevision,
      operations: [
        {
          entityType: 'workouts',
          entityId: templateId,
          operationType: 'upsert',
          baseRevision: 0,
          idempotencyKey: confirmationKey,
          payload,
        },
      ],
    });
    const operation = syncResult.appliedOperations.find(
      (item) => item.idempotencyKey === confirmationKey,
    );
    if (
      !operation ||
      operation.status !== 'applied' ||
      operation.appliedAt === null
    ) {
      throw new AppError(
        409,
        'COACH_CONFIRMATION_SYNC_CONFLICT',
        'The Combined effective Strength template could not be created',
        { conflicts: syncResult.conflicts },
      );
    }

    return markApplied({
      parent,
      result: contract.result,
      applications: contract.applications,
      metadata: {
        applied: true,
        appliedAt: operation.appliedAt,
        appliedRevision: operation.revision,
        confirmationIdempotencyKey: confirmationKey,
        templateId,
        policyVersion: COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
        changeSummary: buildCombinedStrengthAppliedChangeSummary({
          strength,
          review,
          sourceSessionId,
          sourceSessionRevision,
        }),
        provenance: buildCombinedStrengthApplicationProvenance({
          sourceSessionId,
          sourceSessionRevision,
          templateId,
          appliedRevision: operation.revision,
        }),
      },
    });
  };

  return { confirm };
};
