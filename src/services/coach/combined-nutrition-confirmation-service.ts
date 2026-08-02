import { createHash } from 'node:crypto';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
  evaluateCombinedCoachProposal,
  isSupportedCombinedCoachProposalPolicyVersion,
  type CombinedCoachProposalReview,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildCoachApplicationProvenance,
  type CoachApplicationProvenance,
} from './application-provenance.js';
import {
  createNutritionTargetConfirmationService,
  type NutritionTargetConfirmationService,
} from './nutrition-target-confirmation-service.js';

export type ConfirmCombinedNutritionInput = {
  runId: string;
  userId: string;
  deviceId: string;
  idempotencyKey: string;
};

export type CombinedNutritionConfirmationService = {
  confirm(input: ConfirmCombinedNutritionInput): Promise<CoachRunWithAgents>;
};

type NutritionApplicationMetadata = {
  applied: true;
  appliedAt: string;
  appliedRevision: number;
  confirmationIdempotencyKey: string;
  childRunId: string;
  targetId: string;
  requestType: 'nutrition_target_proposal';
  provenance: CoachApplicationProvenance;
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

const createChildIdempotencyKey = (
  parentRunId: string,
  idempotencyKey: string,
): string => {
  const digest = createHash('sha256')
    .update(`${parentRunId}:${idempotencyKey}`)
    .digest('hex')
    .slice(0, 32);
  return `combined-nutrition-${digest}`;
};

const parseAppliedNutrition = (
  runWithAgents: CoachRunWithAgents,
): NutritionApplicationMetadata | null => {
  const { run } = runWithAgents;
  if (
    run.domain !== 'nutrition' ||
    run.requestType !== 'nutrition_target_proposal' ||
    run.status !== 'completed' ||
    !isRecord(run.result) ||
    run.result.kind !== 'nutrition-target-proposal'
  ) {
    throw new AppError(
      409,
      'COACH_COMBINED_NUTRITION_INVALID',
      'Combined Nutrition child is not a completed target proposal',
    );
  }
  if (run.result.applied !== true) return null;
  const appliedAt = readString(run.result.appliedAt, 'Nutrition appliedAt');
  const confirmationIdempotencyKey = readString(
    run.result.confirmationIdempotencyKey,
    'Nutrition confirmation idempotency key',
  );
  const targetId = readString(run.result.targetId, 'Nutrition target id');
  const targetRevision = run.result.targetRevision;
  const appliedRevision = run.result.appliedRevision;
  if (
    !Number.isFinite(Date.parse(appliedAt)) ||
    typeof targetRevision !== 'number' ||
    !Number.isSafeInteger(targetRevision) ||
    targetRevision < 0 ||
    typeof appliedRevision !== 'number' ||
    !Number.isSafeInteger(appliedRevision) ||
    appliedRevision < 0
  ) {
    throw new AppError(
      409,
      'COACH_COMBINED_NUTRITION_INVALID',
      'Applied Nutrition child metadata is invalid',
    );
  }
  return {
    applied: true,
    appliedAt,
    appliedRevision,
    confirmationIdempotencyKey,
    childRunId: run.id,
    targetId,
    requestType: 'nutrition_target_proposal',
    provenance: buildCoachApplicationProvenance({
      sources: [
        {
          entityType: 'nutrition_target',
          entityId: targetId,
          revision: targetRevision,
        },
      ],
      appliedEntity: {
        entityType: 'nutrition_target',
        entityId: targetId,
        revision: appliedRevision,
      },
    }),
  };
};

const assertConfirmableReview = (review: CombinedCoachProposalReview): void => {
  const reconciliation = review.nutritionReconciliation;
  if (
    review.policyVersion !== COMBINED_COACH_PROPOSAL_POLICY_VERSION ||
    (review.status !== 'ready' && review.status !== 'modify') ||
    (review.nutrition.status !== 'ready' &&
      review.nutrition.status !== 'modify') ||
    review.nutrition.targetId === null ||
    review.nutrition.targetRevision === null ||
    review.nutrition.changed !== true ||
    review.nutrition.requiresConfirmation !== true ||
    review.nutrition.applied !== false ||
    reconciliation.status !== 'aligned' ||
    reconciliation.decision !== 'preserve_proposal' ||
    reconciliation.approvedForConfirmation !== true ||
    reconciliation.requiresExplicitConfirmation !== true ||
    reconciliation.automaticApplication !== false ||
    review.requiresExplicitConfirmation !== true ||
    review.automaticApplication !== false
  ) {
    throw new AppError(
      409,
      'COACH_COMBINED_NUTRITION_UNAVAILABLE',
      'The Combined Nutrition proposal cannot be confirmed',
      {
        status: review.status,
        nutritionStatus: review.nutrition.status,
        reconciliationStatus: reconciliation.status,
        changed: review.nutrition.changed,
        applied: review.nutrition.applied,
      },
    );
  }
};

export const createCombinedNutritionConfirmationService = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    nutritionConfirmationService?: NutritionTargetConfirmationService;
    now?: () => Date;
  } = {},
): CombinedNutritionConfirmationService => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const nutritionConfirmationService =
    options.nutritionConfirmationService ??
    createNutritionTargetConfirmationService(db, { repositories });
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
    metadata: NutritionApplicationMetadata;
  }): Promise<CoachRunWithAgents> => {
    await repositories.coachRuns.updateRun({
      id: input.parent.run.id,
      userId: input.parent.run.userId,
      status: 'completed',
      result: {
        ...input.result,
        applications: {
          ...input.applications,
          nutrition: input.metadata,
        },
      },
      updatedAt: new Date(input.metadata.appliedAt),
    });
    return loadRun(input.parent.run.userId, input.parent.run.id);
  };

  const confirm = async (
    input: ConfirmCombinedNutritionInput,
  ): Promise<CoachRunWithAgents> => {
    const parent = await loadRun(input.userId, input.runId);
    const contract = readParentContract(parent);
    const parentApplication = contract.applications.nutrition;
    if (isRecord(parentApplication) && parentApplication.applied === true) {
      return parent;
    }

    const [strength, nutrition, safety] = await Promise.all([
      loadRun(input.userId, contract.childRunIds.strength),
      loadRun(input.userId, contract.childRunIds.nutrition),
      loadRun(input.userId, contract.childRunIds.safety),
    ]);

    const existingApplication = parseAppliedNutrition(nutrition);
    if (existingApplication) {
      return markApplied({
        parent,
        result: contract.result,
        applications: contract.applications,
        metadata: existingApplication,
      });
    }

    const review = evaluateCombinedCoachProposal({
      strength,
      nutrition,
      safety,
    });
    assertConfirmableReview(review);
    const confirmedNutrition = await nutritionConfirmationService.confirm({
      runId: nutrition.run.id,
      userId: input.userId,
      deviceId: input.deviceId,
      idempotencyKey: createChildIdempotencyKey(
        parent.run.id,
        input.idempotencyKey,
      ),
    });
    const metadata = parseAppliedNutrition(confirmedNutrition);
    if (!metadata) {
      throw new AppError(
        409,
        'COACH_COMBINED_NUTRITION_NOT_APPLIED',
        'Nutrition confirmation completed without applied metadata',
      );
    }
    return markApplied({
      parent,
      result: contract.result,
      applications: contract.applications,
      metadata: {
        ...metadata,
        appliedAt: metadata.appliedAt || now().toISOString(),
      },
    });
  };

  return { confirm };
};
