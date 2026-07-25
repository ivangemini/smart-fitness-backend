import { createHash } from 'node:crypto';

import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  STRENGTH_AGENT_NAME,
  strengthAgentContextSchema,
  strengthAgentOutputSchema,
  type StrengthAgentContext,
  type StrengthAgentOutput,
} from '../../modules/coach/agents/index.js';
import {
  STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION,
  validateStrengthStrategyProposal,
} from '../../modules/coach/workers/strength-strategy-guardrail.worker.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
  type StrengthContextSessionRecord,
  type StrengthContextSetRecord,
} from '../../repositories/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import { createSyncService, type SyncService } from '../sync/index.js';
import {
  buildCoachApplicationProvenance,
  type CoachApplicationProvenance,
} from './application-provenance.js';

const persistedStrengthStrategyResultSchema = z
  .object({
    kind: z.literal('strength-strategy-proposal'),
    proposal: strengthAgentOutputSchema,
    guardrail: z
      .object({
        policyVersion: z.literal(STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION),
        status: z.literal('valid'),
        requiresConfirmation: z.literal(true),
        approvedForAutomaticApply: z.literal(false),
      })
      .passthrough(),
    requiresConfirmation: z.literal(true),
    applied: z.boolean(),
    appliedAt: z.string().datetime().optional(),
    appliedRevision: z.number().int().nonnegative().optional(),
    confirmationIdempotencyKey: z.string().optional(),
    templateId: z.string().uuid().optional(),
    provenance: z.unknown().optional(),
  })
  .passthrough();

type PersistedStrengthStrategyResult = z.infer<
  typeof persistedStrengthStrategyResultSchema
>;

export type ConfirmStrengthStrategyInput = {
  runId: string;
  userId: string;
  deviceId: string;
  idempotencyKey: string;
};

export type StrengthStrategyConfirmationService = {
  confirm(input: ConfirmStrengthStrategyInput): Promise<CoachRunWithAgents>;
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
      'Workout revision cannot be represented safely',
    );
  }
  return revision;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const getStrategyAgentContext = (
  runWithAgents: CoachRunWithAgents,
): StrengthAgentContext => {
  const agentRun = runWithAgents.agentRuns.find(
    (item) => item.agentName === STRENGTH_AGENT_NAME && item.status === 'completed',
  );
  if (!agentRun) {
    throw new AppError(
      409,
      'COACH_STRATEGY_CONTEXT_UNAVAILABLE',
      'The persisted Strength Strategy context is unavailable',
    );
  }
  return strengthAgentContextSchema.parse(agentRun.inputSnapshot);
};

const createConfirmationKey = (runId: string, idempotencyKey: string): string =>
  `coach-strength-confirm:${runId}:${idempotencyKey}`;

const createTemplateId = (runId: string): string =>
  createStableUuid(`coach-strength-template:${runId}`);

const buildTemplatePayload = (input: {
  runId: string;
  templateId: string;
  proposal: StrengthAgentOutput;
  context: StrengthAgentContext;
  sourceSessionRevision: number;
  deviceId: string;
  timestamp: Date;
}) => {
  const exerciseMap = new Map<
    string,
    { id: string; name: string; isCustom: false; createdAt: string }
  >();
  for (const set of input.proposal.sets) {
    if (!exerciseMap.has(set.exerciseId)) {
      exerciseMap.set(set.exerciseId, {
        id: set.exerciseId,
        name: set.exerciseName,
        isCustom: false,
        createdAt: input.timestamp.toISOString(),
      });
    }
  }

  return {
    schemaVersion: 1 as const,
    id: input.templateId,
    title: `${input.context.sourceSession.workoutTitle ?? 'Strength Strategy'} · ${input.proposal.strategy}`,
    description: input.proposal.userSummary,
    duration:
      input.context.sourceSession.durationMinutes === null
        ? 'Duration not set'
        : `${input.context.sourceSession.durationMinutes} min`,
    exercises: [...exerciseMap.values()],
    prescription: input.proposal.sets.map((set) => ({
      sourceSetId: set.sourceSetId,
      exerciseId: set.exerciseId,
      exerciseName: set.exerciseName,
      weight: set.weight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      adjustment: set.adjustment,
      rationaleCode: set.rationaleCode,
    })),
    coachMetadata: {
      schemaVersion: 1 as const,
      runId: input.runId,
      sourceSessionId: input.proposal.sourceSessionId,
      sourceSessionRevision: input.sourceSessionRevision,
      strategy: input.proposal.strategy,
      confirmedAt: input.timestamp.toISOString(),
    },
    isCustom: true,
    createdAt: input.timestamp.toISOString(),
    updatedAt: input.timestamp.toISOString(),
    deviceId: input.deviceId,
  };
};

const recoveredOperationMatches = (
  operation: SyncOperationRow,
  templateId: string,
  runId: string,
  proposal: StrengthAgentOutput,
): boolean => {
  if (
    operation.status !== 'applied' ||
    operation.operationType !== 'upsert' ||
    operation.entityType !== 'workouts' ||
    operation.entityId !== templateId ||
    operation.baseRevision === null ||
    toSafeRevision(operation.baseRevision) !== 0 ||
    !isRecord(operation.payload) ||
    !isRecord(operation.payload.coachMetadata) ||
    operation.payload.coachMetadata.runId !== runId ||
    !Array.isArray(operation.payload.prescription)
  ) {
    return false;
  }

  const persistedPrescription = operation.payload.prescription;
  return (
    persistedPrescription.length === proposal.sets.length &&
    persistedPrescription.every((item, index) => {
      const expected = proposal.sets[index];
      return (
        isRecord(item) &&
        expected !== undefined &&
        item.sourceSetId === expected.sourceSetId &&
        item.exerciseId === expected.exerciseId &&
        item.exerciseName === expected.exerciseName &&
        item.weight === expected.weight &&
        item.reps === expected.reps &&
        item.targetRpe === expected.targetRpe &&
        item.adjustment === expected.adjustment &&
        item.rationaleCode === expected.rationaleCode
      );
    })
  );
};

const readRecoveredSourceRevision = (
  operation: SyncOperationRow,
  context: StrengthAgentContext,
): number | undefined => {
  if (context.sourceSession.revision !== undefined) {
    return context.sourceSession.revision;
  }
  if (!isRecord(operation.payload) || !isRecord(operation.payload.coachMetadata)) {
    return undefined;
  }
  const value = operation.payload.coachMetadata.sourceSessionRevision;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
};

const buildProvenance = (input: {
  context: StrengthAgentContext;
  sourceSessionRevision: number;
  templateId: string;
  appliedRevision: number;
}): CoachApplicationProvenance =>
  buildCoachApplicationProvenance({
    sources: [
      {
        entityType: 'workout_session',
        entityId: input.context.sourceSession.id,
        revision: input.sourceSessionRevision,
      },
    ],
    appliedEntity: {
      entityType: 'workout_template',
      entityId: input.templateId,
      revision: input.appliedRevision,
    },
  });

const sourceSetsMatch = (
  context: StrengthAgentContext,
  sets: StrengthContextSetRecord[],
): boolean => {
  const current = sets
    .filter((set) => set.completed)
    .sort(
      (left, right) =>
        left.exerciseOrder - right.exerciseOrder ||
        left.setOrder - right.setOrder ||
        left.id.localeCompare(right.id),
    );
  return (
    current.length === context.sourceSession.sets.length &&
    current.every((set, index) => {
      const source = context.sourceSession.sets[index];
      return (
        source !== undefined &&
        set.id === source.id &&
        set.exerciseId === source.exerciseId &&
        set.exerciseName === source.exerciseName &&
        set.weight === source.weight &&
        set.reps === source.reps &&
        set.actualRpe === source.actualRpe
      );
    })
  );
};

const resolveCurrentSourceRevision = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  context: StrengthAgentContext;
  proposal: StrengthAgentOutput;
}): Promise<number> => {
  if (input.proposal.sourceSessionId !== input.context.sourceSession.id) {
    throw new AppError(
      409,
      'COACH_STRATEGY_CONTEXT_MISMATCH',
      'The Strength proposal source session is inconsistent',
    );
  }

  const session = await input.repositories.strengthContext.getCompletedSessionById(
    input.userId,
    input.context.sourceSession.id,
  );
  if (!session) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_UNAVAILABLE',
      'The source workout session is no longer available',
    );
  }
  const currentRevision = toSafeRevision(session.revision);
  const proposalRevision = input.context.sourceSession.revision;
  if (proposalRevision !== undefined && proposalRevision !== currentRevision) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_STALE',
      'The source workout session changed after this proposal was generated',
      { proposalRevision, currentRevision },
    );
  }

  if (proposalRevision === undefined) {
    const sets = await input.repositories.strengthContext.listSetsForSessions(
      input.userId,
      [session.id],
    );
    if (!sourceSetsMatch(input.context, sets)) {
      throw new AppError(
        409,
        'COACH_SOURCE_SESSION_STALE',
        'The source workout session changed after this legacy proposal was generated',
        { currentRevision },
      );
    }
  }

  return currentRevision;
};

export const createStrengthStrategyConfirmationService = (
  db: Database,
  options: {
    repositories?: RepositoryLayer;
    syncService?: SyncService;
    now?: () => Date;
  } = {},
): StrengthStrategyConfirmationService => {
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
    runWithAgents: CoachRunWithAgents;
    result: PersistedStrengthStrategyResult;
    context: StrengthAgentContext;
    templateId: string;
    appliedAt: Date;
    appliedRevision: number;
    confirmationKey: string;
    sourceSessionRevision?: number;
  }): Promise<CoachRunWithAgents> => {
    const provenance =
      input.sourceSessionRevision === undefined
        ? undefined
        : buildProvenance({
            context: input.context,
            sourceSessionRevision: input.sourceSessionRevision,
            templateId: input.templateId,
            appliedRevision: input.appliedRevision,
          });
    await repositories.coachRuns.updateRun({
      id: input.runWithAgents.run.id,
      userId: input.runWithAgents.run.userId,
      status: 'completed',
      result: {
        ...input.result,
        applied: true,
        appliedAt: input.appliedAt.toISOString(),
        appliedRevision: input.appliedRevision,
        confirmationIdempotencyKey: input.confirmationKey,
        templateId: input.templateId,
        ...(provenance ? { provenance } : {}),
      },
      updatedAt: input.appliedAt,
    });
    return loadRun(input.runWithAgents.run.userId, input.runWithAgents.run.id);
  };

  const confirm = async (
    input: ConfirmStrengthStrategyInput,
  ): Promise<CoachRunWithAgents> => {
    const runWithAgents = await loadRun(input.userId, input.runId);
    const { run } = runWithAgents;
    if (
      run.domain !== 'strength' ||
      run.requestType !== 'strength_strategy_proposal' ||
      run.status !== 'completed'
    ) {
      throw new AppError(
        409,
        'COACH_PROPOSAL_NOT_CONFIRMABLE',
        'Coach run is not a completed Strength Strategy proposal',
      );
    }

    const result = persistedStrengthStrategyResultSchema.parse(run.result);
    if (result.applied) return runWithAgents;

    const context = getStrategyAgentContext(runWithAgents);
    const guardrail = validateStrengthStrategyProposal(context, result.proposal);
    if (guardrail.status !== 'valid') {
      throw new AppError(
        409,
        'COACH_PROPOSAL_REVALIDATION_FAILED',
        'The Strength Strategy proposal no longer passes deterministic guardrails',
        { issues: guardrail.issues },
      );
    }

    const templateId = createTemplateId(run.id);
    const confirmationKey = createConfirmationKey(run.id, input.idempotencyKey);
    const existingOperation = await repositories.sync.findOperationByIdempotencyKey(
      input.userId,
      confirmationKey,
    );
    if (existingOperation) {
      if (!recoveredOperationMatches(existingOperation, templateId, run.id, result.proposal)) {
        throw new AppError(
          409,
          'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
          'Confirmation idempotency key is already associated with another operation',
        );
      }
      return markApplied({
        runWithAgents,
        result,
        context,
        templateId,
        appliedAt: existingOperation.appliedAt ?? now(),
        appliedRevision: toSafeRevision(existingOperation.revision),
        confirmationKey,
        sourceSessionRevision: readRecoveredSourceRevision(existingOperation, context),
      });
    }

    const sourceSessionRevision = await resolveCurrentSourceRevision({
      repositories,
      userId: input.userId,
      context,
      proposal: result.proposal,
    });
    const existingTemplate = await repositories.workoutTemplates.getById(templateId);
    if (existingTemplate) {
      throw new AppError(
        409,
        'COACH_TEMPLATE_ID_CONFLICT',
        'The generated workout template id is already in use',
      );
    }

    const timestamp = now();
    const payload = buildTemplatePayload({
      runId: run.id,
      templateId,
      proposal: result.proposal,
      context,
      sourceSessionRevision,
      deviceId: input.deviceId,
      timestamp,
    });
    const serverRevision = await repositories.sync.getLatestRevisionValue(input.userId);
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
    if (!operation || operation.status !== 'applied' || operation.appliedAt === null) {
      throw new AppError(
        409,
        'COACH_CONFIRMATION_SYNC_CONFLICT',
        'The Strength Strategy template could not be created',
        { conflicts: syncResult.conflicts },
      );
    }

    return markApplied({
      runWithAgents,
      result,
      context,
      templateId,
      appliedAt: new Date(operation.appliedAt),
      appliedRevision: operation.revision,
      confirmationKey,
      sourceSessionRevision,
    });
  };

  return { confirm };
};
