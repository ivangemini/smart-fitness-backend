import type { Database } from '../../db/client.js';
import { TrainerCollaborationRepository } from '../../repositories/trainer-collaboration-repository.js';
import { TrainerProposalRepository } from '../../repositories/trainer-proposal-repository.js';
import { TrainerProposalTargetRepository } from '../../repositories/trainer-proposal-target-repository.js';
import { UserRepository } from '../../repositories/user-repository.js';
import type { TrainerRelationshipRow } from '../../schema/trainer-collaboration.js';
import {
  TRAINER_PROPOSAL_SCHEMA_VERSION,
  type TrainerProposalRow,
  type TrainerProposalStatus,
  type TrainerWorkoutTemplateMetadataPatch,
  type TrainerWorkoutTemplateMetadataSnapshot,
} from '../../schema/trainer-proposals.js';
import { TrainerCollaborationServiceError } from './index.js';

export const TRAINER_PROPOSAL_TYPE = 'workout_template_metadata_patch' as const;
export const TRAINER_PROPOSAL_TARGET_TYPE = 'workout_template' as const;
const TRAINER_PROPOSAL_FIELDS = [
  'name',
  'goal',
  'difficulty',
  'durationWeeks',
  'cadencePerWeek',
] as const satisfies readonly (keyof TrainerWorkoutTemplateMetadataSnapshot)[];

const requireActiveRelationship = async (
  relationships: TrainerCollaborationRepository,
  relationshipId: string,
  actorUserId: string,
): Promise<TrainerRelationshipRow> => {
  const relationship = await relationships.getForActor(
    relationshipId,
    actorUserId,
  );
  if (!relationship) {
    throw new TrainerCollaborationServiceError(
      'TRAINER_RELATIONSHIP_NOT_FOUND',
      'Trainer relationship not found',
    );
  }
  if (relationship.status !== 'active') {
    throw new TrainerCollaborationServiceError(
      'TRAINER_SCOPE_NOT_AUTHORIZED',
      'Trainer relationship is not active',
    );
  }
  return relationship;
};

const normalizePatch = (
  input: TrainerWorkoutTemplateMetadataPatch,
): TrainerWorkoutTemplateMetadataPatch => {
  const patch: TrainerWorkoutTemplateMetadataPatch = {};
  if (input.name !== undefined) {
    const value = input.name.trim();
    if (!value || value.length > 160) throwInvalidProposal();
    patch.name = value;
  }
  if (input.goal !== undefined) {
    const value = input.goal.trim();
    if (!value || value.length > 160) throwInvalidProposal();
    patch.goal = value;
  }
  if (input.difficulty !== undefined) {
    const value = input.difficulty.trim();
    if (!value || value.length > 32) throwInvalidProposal();
    patch.difficulty = value;
  }
  if (input.durationWeeks !== undefined) {
    if (
      !Number.isInteger(input.durationWeeks) ||
      input.durationWeeks < 1 ||
      input.durationWeeks > 104
    ) {
      throwInvalidProposal();
    }
    patch.durationWeeks = input.durationWeeks;
  }
  if (input.cadencePerWeek !== undefined) {
    if (
      !Number.isInteger(input.cadencePerWeek) ||
      input.cadencePerWeek < 1 ||
      input.cadencePerWeek > 14
    ) {
      throwInvalidProposal();
    }
    patch.cadencePerWeek = input.cadencePerWeek;
  }
  if (Object.keys(patch).length === 0) throwInvalidProposal();
  return patch;
};

const throwInvalidProposal = (): never => {
  throw new TrainerCollaborationServiceError(
    'TRAINER_PROPOSAL_INVALID',
    'Trainer proposal is invalid',
  );
};

const snapshotFromTarget = (target: {
  name: string;
  goal: string;
  difficulty: string;
  durationWeeks: number;
  cadencePerWeek: number;
}): TrainerWorkoutTemplateMetadataSnapshot => ({
  name: target.name,
  goal: target.goal,
  difficulty: target.difficulty,
  durationWeeks: target.durationWeeks,
  cadencePerWeek: target.cadencePerWeek,
});

const buildChanges = (
  before: TrainerWorkoutTemplateMetadataSnapshot,
  patch: TrainerWorkoutTemplateMetadataPatch,
) =>
  TRAINER_PROPOSAL_FIELDS.filter(
    (field) => patch[field] !== undefined && patch[field] !== before[field],
  ).map((field) => ({
    field,
    before: before[field],
    after: patch[field] as string | number,
  }));

export const presentTrainerProposal = async (
  db: Database,
  row: TrainerProposalRow,
) => {
  const users = new UserRepository(db);
  const targets = new TrainerProposalTargetRepository(db);
  const trainer = await users.getById(row.trainerUserId);
  if (!trainer) {
    throw new TrainerCollaborationServiceError(
      'TRAINER_RELATIONSHIP_NOT_FOUND',
      'Trainer account not found',
    );
  }
  const currentTarget = await targets.getWorkoutTemplate(
    row.clientUserId,
    row.targetId,
  );
  const targetState = !currentTarget
    ? ('unavailable' as const)
    : currentTarget.revision !== row.targetRevision
      ? ('stale' as const)
      : ('current' as const);

  return {
    schemaVersion: TRAINER_PROPOSAL_SCHEMA_VERSION,
    id: row.id,
    relationshipId: row.relationshipId,
    author: { role: 'trainer' as const, displayName: trainer.displayName },
    status: row.status as TrainerProposalStatus,
    proposalType: TRAINER_PROPOSAL_TYPE,
    target: {
      type: TRAINER_PROPOSAL_TARGET_TYPE,
      id: row.targetId,
      expectedRevision: row.targetRevision.toString(),
      currentRevision: currentTarget?.revision.toString() ?? null,
      state: targetState,
    },
    before: row.beforeSnapshot,
    patch: row.patch,
    changes: buildChanges(row.beforeSnapshot, row.patch),
    message: row.message,
    createdAt: row.createdAt.toISOString(),
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    appliedRevision: row.appliedRevision?.toString() ?? null,
    appliedSyncOperationId: row.appliedSyncOperationId ?? null,
  };
};

export const createTrainerCollaborationC4Service = (
  db: Database,
  options: { now?: () => Date } = {},
) => {
  const relationships = new TrainerCollaborationRepository(db);
  const proposals = new TrainerProposalRepository(db);
  const targets = new TrainerProposalTargetRepository(db);
  const now = options.now ?? (() => new Date());

  return {
    async listProposals(input: {
      relationshipId: string;
      actorUserId: string;
    }) {
      const relationship = await requireActiveRelationship(
        relationships,
        input.relationshipId,
        input.actorUserId,
      );
      const rows = await proposals.listByRelationship(relationship.id);
      return Promise.all(rows.map((row) => presentTrainerProposal(db, row)));
    },

    async createProposal(input: {
      relationshipId: string;
      trainerUserId: string;
      targetId: string;
      patch: TrainerWorkoutTemplateMetadataPatch;
      message?: string | null;
      idempotencyKey: string;
    }) {
      const relationship = await requireActiveRelationship(
        relationships,
        input.relationshipId,
        input.trainerUserId,
      );
      if (relationship.trainerUserId !== input.trainerUserId) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Only the trainer can create trainer proposals',
        );
      }
      if (
        !(await relationships.hasActiveScope({
          relationshipId: relationship.id,
          trainerUserId: input.trainerUserId,
          clientUserId: relationship.clientUserId,
          scope: 'workout_templates',
        }))
      ) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Workout-template scope is required for this proposal',
        );
      }

      const target = await targets.getWorkoutTemplate(
        relationship.clientUserId,
        input.targetId,
      );
      if (!target) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_PROPOSAL_TARGET_NOT_FOUND',
          'Trainer proposal target was not found',
        );
      }
      const before = snapshotFromTarget(target);
      const patch = normalizePatch(input.patch);
      if (buildChanges(before, patch).length === 0) throwInvalidProposal();
      const message = input.message?.trim() || null;
      if (message && message.length > 2000) throwInvalidProposal();

      return presentTrainerProposal(
        db,
        await proposals.create({
          relationshipId: relationship.id,
          trainerUserId: relationship.trainerUserId,
          clientUserId: relationship.clientUserId,
          proposalType: TRAINER_PROPOSAL_TYPE,
          targetType: TRAINER_PROPOSAL_TARGET_TYPE,
          targetId: target.id,
          targetRevision: target.revision,
          beforeSnapshot: before,
          patch,
          message,
          idempotencyKey: input.idempotencyKey,
        }),
      );
    },

    async withdrawProposal(input: {
      relationshipId: string;
      proposalId: string;
      trainerUserId: string;
    }) {
      const relationship = await requireActiveRelationship(
        relationships,
        input.relationshipId,
        input.trainerUserId,
      );
      if (relationship.trainerUserId !== input.trainerUserId) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Only the trainer can withdraw trainer proposals',
        );
      }
      const row = await proposals.withdraw({
        proposalId: input.proposalId,
        relationshipId: relationship.id,
        trainerUserId: input.trainerUserId,
        withdrawnAt: now(),
      });
      if (!row) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_PROPOSAL_NOT_FOUND',
          'Trainer proposal was not found',
        );
      }
      return presentTrainerProposal(db, row);
    },
  };
};
