import type { Database } from '../../db/client.js';
import { TrainerCollaborationRepository } from '../../repositories/trainer-collaboration-repository.js';
import { UserRepository } from '../../repositories/user-repository.js';
import type { TrainerRelationshipRow } from '../../schema/trainer-collaboration.js';

export const TRAINER_COLLABORATION_SCHEMA_VERSION = 1 as const;
export const TRAINER_READ_SCOPES = [
  'workout_history_summary',
  'workout_templates',
  'training_programs',
  'progress_summary',
  'recovery_summary',
] as const;

export type TrainerReadScope = (typeof TRAINER_READ_SCOPES)[number];
export type TrainerRelationshipStatus = 'invited' | 'active' | 'revoked';

export type TrainerRelationshipDto = {
  schemaVersion: typeof TRAINER_COLLABORATION_SCHEMA_VERSION;
  id: string;
  client: { userId: string; displayName: string | null };
  trainer: { userId: string; displayName: string | null };
  status: TrainerRelationshipStatus;
  scopes: readonly TrainerReadScope[];
  createdAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};

type TrainerCollaborationErrorCode =
  | 'TRAINER_INVITATION_INVALID'
  | 'TRAINER_INVITATION_ALREADY_OPEN'
  | 'TRAINER_TARGET_NOT_FOUND'
  | 'TRAINER_RELATIONSHIP_NOT_FOUND'
  | 'TRAINER_SCOPE_NOT_AUTHORIZED'
  | 'TRAINER_PROPOSAL_INVALID'
  | 'TRAINER_PROPOSAL_NOT_FOUND'
  | 'TRAINER_PROPOSAL_TARGET_NOT_FOUND'
  | 'TRAINER_PROPOSAL_STALE'
  | 'TRAINER_PROPOSAL_TERMINAL';

export class TrainerCollaborationServiceError extends Error {
  constructor(
    readonly code: TrainerCollaborationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TrainerCollaborationServiceError';
  }
}

const scopeSet = new Set<string>(TRAINER_READ_SCOPES);

export const normalizeTrainerReadScopes = (
  scopes: readonly string[],
): TrainerReadScope[] => {
  if (scopes.length === 0 || scopes.length > TRAINER_READ_SCOPES.length) {
    throw new TrainerCollaborationServiceError(
      'TRAINER_INVITATION_INVALID',
      'At least one allowlisted trainer scope is required',
    );
  }
  const unique = new Set<string>();
  for (const scope of scopes) {
    if (!scopeSet.has(scope) || unique.has(scope)) {
      throw new TrainerCollaborationServiceError(
        'TRAINER_INVITATION_INVALID',
        'Trainer scopes must be unique and allowlisted',
      );
    }
    unique.add(scope);
  }
  return TRAINER_READ_SCOPES.filter((scope) => unique.has(scope));
};

const relationshipStatus = (
  row: TrainerRelationshipRow,
): TrainerRelationshipStatus => row.status as TrainerRelationshipStatus;

export const createTrainerCollaborationService = (
  db: Database,
  options: { now?: () => Date } = {},
) => {
  const relationships = new TrainerCollaborationRepository(db);
  const users = new UserRepository(db);
  const now = options.now ?? (() => new Date());

  const toDto = async (
    row: TrainerRelationshipRow,
  ): Promise<TrainerRelationshipDto> => {
    const [client, trainer] = await Promise.all([
      users.getById(row.clientUserId),
      users.getById(row.trainerUserId),
    ]);
    if (!client || !trainer) {
      throw new TrainerCollaborationServiceError(
        'TRAINER_RELATIONSHIP_NOT_FOUND',
        'Trainer relationship participant not found',
      );
    }
    return {
      schemaVersion: TRAINER_COLLABORATION_SCHEMA_VERSION,
      id: row.id,
      client: { userId: client.id, displayName: client.displayName },
      trainer: { userId: trainer.id, displayName: trainer.displayName },
      status: relationshipStatus(row),
      scopes: normalizeTrainerReadScopes(row.scopes),
      createdAt: row.createdAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  };

  return {
    async createInvitation(input: {
      clientUserId: string;
      trainerUserId: string;
      scopes: readonly string[];
    }): Promise<TrainerRelationshipDto> {
      if (
        !input.clientUserId ||
        !input.trainerUserId ||
        input.clientUserId === input.trainerUserId
      ) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_INVITATION_INVALID',
          'Trainer invitation participants are invalid',
        );
      }
      const scopes = normalizeTrainerReadScopes(input.scopes);
      const trainer = await users.getById(input.trainerUserId);
      if (!trainer) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_TARGET_NOT_FOUND',
          'Trainer account not found',
        );
      }
      if (
        await relationships.findOpenPair(
          input.clientUserId,
          input.trainerUserId,
        )
      ) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_INVITATION_ALREADY_OPEN',
          'An open trainer relationship already exists',
        );
      }
      return toDto(
        await relationships.createInvitation({
          clientUserId: input.clientUserId,
          trainerUserId: input.trainerUserId,
          scopes,
        }),
      );
    },

    async listRelationships(userId: string): Promise<TrainerRelationshipDto[]> {
      const rows = await relationships.listForActor(userId);
      return Promise.all(rows.map(toDto));
    },

    async acceptInvitation(input: {
      relationshipId: string;
      trainerUserId: string;
    }): Promise<TrainerRelationshipDto> {
      const row = await relationships.acceptInvitation(
        input.relationshipId,
        input.trainerUserId,
        now(),
      );
      if (!row) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_RELATIONSHIP_NOT_FOUND',
          'Trainer invitation not found',
        );
      }
      return toDto(row);
    },

    async revokeRelationship(input: {
      relationshipId: string;
      actorUserId: string;
    }): Promise<TrainerRelationshipDto> {
      const row = await relationships.revokeRelationship(
        input.relationshipId,
        input.actorUserId,
        now(),
      );
      if (!row) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_RELATIONSHIP_NOT_FOUND',
          'Trainer relationship not found',
        );
      }
      return toDto(row);
    },

    async assertTrainerReadScope(input: {
      relationshipId: string;
      trainerUserId: string;
      clientUserId: string;
      scope: TrainerReadScope;
    }): Promise<void> {
      const authorized = await relationships.hasActiveScope(input);
      if (!authorized) {
        throw new TrainerCollaborationServiceError(
          'TRAINER_SCOPE_NOT_AUTHORIZED',
          'Trainer relationship does not authorize this scope',
        );
      }
    },
  };
};
