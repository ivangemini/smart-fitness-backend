import type { Database } from '../../db/client.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import { TrainerCollaborationRepository } from '../../repositories/trainer-collaboration-repository.js';
import { TrainerProposalRepository } from '../../repositories/trainer-proposal-repository.js';
import type { WorkoutTemplateSnapshot } from '../../repositories/workout-template-repository.js';
import type { TrainerProposalRow } from '../../schema/trainer-proposals.js';
import { presentTrainerProposal } from './c4.js';
import { TrainerCollaborationServiceError } from './index.js';

const APPLY_IDEMPOTENCY_PREFIX = 'trainer-proposal-apply:';

const throwUnauthorized = (message: string): never => {
  throw new TrainerCollaborationServiceError(
    'TRAINER_SCOPE_NOT_AUTHORIZED',
    message,
  );
};

const isWorkoutTemplateSnapshot = (
  value: Record<string, unknown> | null,
): value is WorkoutTemplateSnapshot =>
  Boolean(
    value &&
    value.schemaVersion === 1 &&
    typeof value.duration === 'string' &&
    Array.isArray(value.exercises) &&
    value.exercises.length > 0 &&
    typeof value.isCustom === 'boolean',
  );

const assertClientAuthority = async (input: {
  relationships: TrainerCollaborationRepository;
  relationshipId: string;
  clientUserId: string;
}) => {
  const relationship = await input.relationships.getForActorForUpdate(
    input.relationshipId,
    input.clientUserId,
  );
  if (!relationship) {
    throw new TrainerCollaborationServiceError(
      'TRAINER_RELATIONSHIP_NOT_FOUND',
      'Trainer relationship not found',
    );
  }
  if (
    relationship.clientUserId !== input.clientUserId ||
    relationship.status !== 'active'
  ) {
    throwUnauthorized('Only the active client can decide trainer proposals');
  }
  if (
    !(await input.relationships.hasActiveScope({
      relationshipId: relationship.id,
      trainerUserId: relationship.trainerUserId,
      clientUserId: relationship.clientUserId,
      scope: 'workout_templates',
    }))
  ) {
    throwUnauthorized('Workout-template scope is no longer authorized');
  }
  return relationship;
};

const loadLockedProposal = async (input: {
  proposals: TrainerProposalRepository;
  proposalId: string;
  relationshipId: string;
  clientUserId: string;
}): Promise<TrainerProposalRow> => {
  const proposal = await input.proposals.getForClientForUpdate(input);
  if (!proposal) {
    throw new TrainerCollaborationServiceError(
      'TRAINER_PROPOSAL_NOT_FOUND',
      'Trainer proposal was not found',
    );
  }
  return proposal;
};

export const createTrainerCollaborationC5Service = (
  db: Database,
  options: { now?: () => Date } = {},
) => {
  const repositories = createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());

  return {
    async rejectProposal(input: {
      relationshipId: string;
      proposalId: string;
      clientUserId: string;
    }) {
      const row = await repositories.runInTransaction(async (tx) => {
        const relationships = new TrainerCollaborationRepository(tx.db);
        const proposals = new TrainerProposalRepository(tx.db);
        await assertClientAuthority({
          relationships,
          relationshipId: input.relationshipId,
          clientUserId: input.clientUserId,
        });
        const proposal = await loadLockedProposal({
          proposals,
          proposalId: input.proposalId,
          relationshipId: input.relationshipId,
          clientUserId: input.clientUserId,
        });
        if (proposal.status === 'rejected') return proposal;
        if (proposal.status !== 'pending') {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_TERMINAL',
            'Trainer proposal already has a terminal outcome',
          );
        }
        const rejected = await proposals.markRejected({
          proposalId: proposal.id,
          relationshipId: proposal.relationshipId,
          clientUserId: proposal.clientUserId,
          resolvedAt: now(),
        });
        if (!rejected) {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_TERMINAL',
            'Trainer proposal already has a terminal outcome',
          );
        }
        return rejected;
      });
      return presentTrainerProposal(db, row);
    },

    async applyProposal(input: {
      relationshipId: string;
      proposalId: string;
      clientUserId: string;
    }) {
      const row = await repositories.runInTransaction(async (tx) => {
        const relationships = new TrainerCollaborationRepository(tx.db);
        const proposals = new TrainerProposalRepository(tx.db);
        await assertClientAuthority({
          relationships,
          relationshipId: input.relationshipId,
          clientUserId: input.clientUserId,
        });
        const proposal = await loadLockedProposal({
          proposals,
          proposalId: input.proposalId,
          relationshipId: input.relationshipId,
          clientUserId: input.clientUserId,
        });
        if (proposal.status === 'applied') return proposal;
        if (proposal.status !== 'pending') {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_TERMINAL',
            'Trainer proposal already has a terminal outcome',
          );
        }

        await tx.sync.lockUserRevision(input.clientUserId);
        const target = await tx.workoutTemplates.getById(proposal.targetId);
        if (!target) {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_STALE',
            'Trainer proposal target changed before Apply',
          );
        }
        if (
          target.userId !== input.clientUserId ||
          target.deletedAt ||
          target.revision !== proposal.targetRevision
        ) {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_STALE',
            'Trainer proposal target changed before Apply',
          );
        }
        const templateSnapshot = target.templateData;
        if (!isWorkoutTemplateSnapshot(templateSnapshot)) {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_STALE',
            'Trainer proposal target cannot be safely synchronized',
          );
        }

        const appliedAt = now();
        const currentServerRevision = Number(
          await tx.sync.getServerRevision(input.clientUserId),
        );
        const revision =
          Math.max(currentServerRevision, Number(target.revision)) + 1;
        const patch = proposal.patch;
        const title = patch.name ?? target.name;
        const goal = patch.goal ?? target.goal;
        const difficulty = patch.difficulty ?? target.difficulty;
        const durationWeeks = patch.durationWeeks ?? target.durationWeeks;
        const cadencePerWeek = patch.cadencePerWeek ?? target.cadencePerWeek;
        const payload = {
          ...templateSnapshot,
          schemaVersion: 1 as const,
          id: target.id,
          title,
          ...(target.description === null
            ? {}
            : { description: target.description }),
          goal,
          difficulty,
          durationWeeks,
          cadencePerWeek,
          createdAt: target.createdAt.toISOString(),
          updatedAt: appliedAt.toISOString(),
        };

        await tx.workoutTemplates.upsert({
          id: target.id,
          userId: input.clientUserId,
          title,
          description: target.description,
          goal,
          difficulty,
          durationWeeks,
          cadencePerWeek,
          snapshot: templateSnapshot,
          deviceId: null,
          revision,
          createdAt: target.createdAt,
          updatedAt: appliedAt,
        });
        const operation = await tx.sync.createOperation({
          userId: input.clientUserId,
          deviceId: null,
          entityType: 'workout_templates',
          entityId: target.id,
          operationType: 'upsert',
          status: 'applied',
          baseRevision: Number(proposal.targetRevision),
          revision,
          payload,
          idempotencyKey: `${APPLY_IDEMPOTENCY_PREFIX}${proposal.id}`,
          appliedAt,
        });
        const applied = await proposals.markApplied({
          proposalId: proposal.id,
          relationshipId: proposal.relationshipId,
          clientUserId: proposal.clientUserId,
          resolvedAt: appliedAt,
          appliedRevision: revision,
          appliedSyncOperationId: operation.id,
        });
        if (!applied) {
          throw new TrainerCollaborationServiceError(
            'TRAINER_PROPOSAL_TERMINAL',
            'Trainer proposal already has a terminal outcome',
          );
        }
        return applied;
      });
      return presentTrainerProposal(db, row);
    },
  };
};
