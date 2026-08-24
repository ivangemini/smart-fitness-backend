import type { Database } from '../../db/client.js';
import { TrainerCollaborationRepository } from '../../repositories/trainer-collaboration-repository.js';
import { TrainerCommentRepository } from '../../repositories/trainer-comment-repository.js';
import { TrainerEvidenceRepository } from '../../repositories/trainer-evidence-repository.js';
import { UserRepository } from '../../repositories/user-repository.js';
import type { TrainerRelationshipRow } from '../../schema/trainer-collaboration.js';
import { TRAINER_COMMENT_SCHEMA_VERSION } from '../../schema/trainer-comments.js';
import {
  type TrainerReadScope,
  TrainerCollaborationServiceError,
} from './index.js';

export const TRAINER_EVIDENCE_SCHEMA_VERSION = 1 as const;

const requireRelationship = async (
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

const toCommentDto = (
  row: Awaited<ReturnType<TrainerCommentRepository['create']>>,
  trainerDisplayName: string | null,
) => ({
  schemaVersion: TRAINER_COMMENT_SCHEMA_VERSION,
  id: row.id,
  relationshipId: row.relationshipId,
  author: {
    role: 'trainer' as const,
    displayName: trainerDisplayName,
  },
  body: row.body,
  createdAt: row.createdAt.toISOString(),
});

export const createTrainerCollaborationC3Service = (db: Database) => {
  const relationships = new TrainerCollaborationRepository(db);
  const comments = new TrainerCommentRepository(db);
  const evidence = new TrainerEvidenceRepository(db);
  const users = new UserRepository(db);

  return {
    async loadEvidence(input: {
      relationshipId: string;
      trainerUserId: string;
      scope: TrainerReadScope;
    }) {
      const relationship = await requireRelationship(
        relationships,
        input.relationshipId,
        input.trainerUserId,
      );
      if (relationship.trainerUserId !== input.trainerUserId) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Only the trainer can read client evidence',
        );
      }
      if (
        !(await relationships.hasActiveScope({
          relationshipId: relationship.id,
          trainerUserId: input.trainerUserId,
          clientUserId: relationship.clientUserId,
          scope: input.scope,
        }))
      ) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Trainer scope is not authorized',
        );
      }

      let data: unknown;
      switch (input.scope) {
        case 'workout_history_summary':
          data = await evidence.listWorkoutHistorySummary(
            relationship.clientUserId,
          );
          break;
        case 'workout_templates':
          data = await evidence.listWorkoutTemplates(relationship.clientUserId);
          break;
        case 'training_programs':
          data = await evidence.listTrainingPrograms(relationship.clientUserId);
          break;
        case 'progress_summary':
          data = await evidence.loadProgressSummary(relationship.clientUserId);
          break;
        case 'recovery_summary':
          data = await evidence.listRecoverySummary(relationship.clientUserId);
          break;
      }

      return {
        schemaVersion: TRAINER_EVIDENCE_SCHEMA_VERSION,
        relationshipId: relationship.id,
        scope: input.scope,
        data,
      };
    },

    async listComments(input: {
      relationshipId: string;
      actorUserId: string;
    }) {
      const relationship = await requireRelationship(
        relationships,
        input.relationshipId,
        input.actorUserId,
      );
      const trainer = await users.getById(relationship.trainerUserId);
      if (!trainer) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_RELATIONSHIP_NOT_FOUND',
          'Trainer account not found',
        );
      }
      const rows = await comments.listByRelationship(relationship.id);
      return rows.map((row) => toCommentDto(row, trainer.displayName));
    },

    async createComment(input: {
      relationshipId: string;
      trainerUserId: string;
      body: string;
      idempotencyKey: string;
    }) {
      const relationship = await requireRelationship(
        relationships,
        input.relationshipId,
        input.trainerUserId,
      );
      if (relationship.trainerUserId !== input.trainerUserId) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Only the trainer can author trainer comments',
        );
      }
      const trainer = await users.getById(relationship.trainerUserId);
      if (!trainer) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_RELATIONSHIP_NOT_FOUND',
          'Trainer account not found',
        );
      }
      const row = await comments.create({
        relationshipId: relationship.id,
        trainerUserId: relationship.trainerUserId,
        clientUserId: relationship.clientUserId,
        body: input.body.trim(),
        idempotencyKey: input.idempotencyKey,
      });
      return toCommentDto(row, trainer.displayName);
    },
  };
};
