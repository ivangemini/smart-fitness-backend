import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';

import { DataAccessExportRepositoryBase } from './data-access-export-repository-base.js';
import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import {
  trainerRelationshipEvents,
  trainerRelationships,
} from '../schema/trainer-collaboration.js';
import { trainerComments } from '../schema/trainer-comments.js';
import { trainerProposals } from '../schema/trainer-proposals.js';
import { users } from '../schema/users.js';

export const DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIPS = 500 as const;
export const DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIP_EVENTS = 1500 as const;
export const DATA_ACCESS_EXPORT_MAX_TRAINER_COMMENTS = 2000 as const;
export const DATA_ACCESS_EXPORT_MAX_TRAINER_PROPOSALS = 2000 as const;

export type DataAccessExportTrainerRelationshipRecord = {
  id: string;
  clientUserId: string;
  trainerUserId: string;
  status: string;
  scopes: readonly string[];
  createdAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
};

export type DataAccessExportTrainerRelationshipEventRecord = {
  relationshipId: string;
  eventType: string;
  createdAt: Date;
};

export type DataAccessExportTrainerCommentRecord = {
  relationshipId: string;
  trainerUserId: string;
  body: string;
  createdAt: Date;
};

export type DataAccessExportTrainerProposalRecord = {
  id: string;
  relationshipId: string;
  trainerUserId: string;
  clientUserId: string;
  proposalType: string;
  status: string;
  targetType: string;
  targetId: string;
  targetRevision: bigint;
  beforeSnapshot: Record<string, unknown>;
  patch: Record<string, unknown>;
  message: string | null;
  createdAt: Date;
  withdrawnAt: Date | null;
  resolvedAt: Date | null;
  appliedRevision: bigint | null;
  appliedSyncOperationId: string | null;
};

export type DataAccessExportTrainerCollaborationRecords = {
  relationships: readonly DataAccessExportTrainerRelationshipRecord[];
  events: readonly DataAccessExportTrainerRelationshipEventRecord[];
  comments: readonly DataAccessExportTrainerCommentRecord[];
  proposals: readonly DataAccessExportTrainerProposalRecord[];
};

export class DataAccessExportTrainerCollaborationRepository extends DataAccessExportRepositoryBase {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportTrainerCollaborationRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.inDataAccessExportSnapshot(async (transaction) => {
          const [owner] = await transaction
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const relationshipRows = await transaction
            .select({
              id: trainerRelationships.id,
              clientUserId: trainerRelationships.clientUserId,
              trainerUserId: trainerRelationships.trainerUserId,
              status: trainerRelationships.status,
              scopes: trainerRelationships.scopes,
              createdAt: trainerRelationships.createdAt,
              acceptedAt: trainerRelationships.acceptedAt,
              revokedAt: trainerRelationships.revokedAt,
            })
            .from(trainerRelationships)
            .where(
              or(
                eq(trainerRelationships.clientUserId, ownerUserId),
                eq(trainerRelationships.trainerUserId, ownerUserId),
              ),
            )
            .orderBy(
              asc(trainerRelationships.createdAt),
              asc(trainerRelationships.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIPS + 1);

          if (
            relationshipRows.length >
            DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIPS
          ) {
            throw new ValidationRepositoryError(
              'Data export trainer relationship limit exceeded',
              {
                maxRelationships: DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIPS,
              },
            );
          }

          const relationshipIds = relationshipRows.map((row) => row.id);
          const eventRows =
            relationshipIds.length === 0
              ? []
              : await transaction
                  .select({
                    relationshipId: trainerRelationshipEvents.relationshipId,
                    eventType: trainerRelationshipEvents.eventType,
                    createdAt: trainerRelationshipEvents.createdAt,
                  })
                  .from(trainerRelationshipEvents)
                  .where(
                    inArray(
                      trainerRelationshipEvents.relationshipId,
                      relationshipIds,
                    ),
                  )
                  .orderBy(
                    asc(trainerRelationshipEvents.createdAt),
                    asc(trainerRelationshipEvents.id),
                  )
                  .limit(
                    DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIP_EVENTS + 1,
                  );

          if (
            eventRows.length >
            DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIP_EVENTS
          ) {
            throw new ValidationRepositoryError(
              'Data export trainer relationship event limit exceeded',
              { maxEvents: DATA_ACCESS_EXPORT_MAX_TRAINER_RELATIONSHIP_EVENTS },
            );
          }

          const commentRows =
            relationshipIds.length === 0
              ? []
              : await transaction
                  .select({
                    relationshipId: trainerComments.relationshipId,
                    trainerUserId: trainerComments.trainerUserId,
                    body: trainerComments.body,
                    createdAt: trainerComments.createdAt,
                  })
                  .from(trainerComments)
                  .where(
                    inArray(trainerComments.relationshipId, relationshipIds),
                  )
                  .orderBy(
                    asc(trainerComments.createdAt),
                    asc(trainerComments.id),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_TRAINER_COMMENTS + 1);

          if (commentRows.length > DATA_ACCESS_EXPORT_MAX_TRAINER_COMMENTS) {
            throw new ValidationRepositoryError(
              'Data export trainer comment limit exceeded',
              { maxComments: DATA_ACCESS_EXPORT_MAX_TRAINER_COMMENTS },
            );
          }

          const proposalRows =
            relationshipIds.length === 0
              ? []
              : await transaction
                  .select({
                    id: trainerProposals.id,
                    relationshipId: trainerProposals.relationshipId,
                    trainerUserId: trainerProposals.trainerUserId,
                    clientUserId: trainerProposals.clientUserId,
                    proposalType: trainerProposals.proposalType,
                    status: trainerProposals.status,
                    targetType: trainerProposals.targetType,
                    targetId: trainerProposals.targetId,
                    targetRevision: trainerProposals.targetRevision,
                    beforeSnapshot: trainerProposals.beforeSnapshot,
                    patch: trainerProposals.patch,
                    message: trainerProposals.message,
                    createdAt: trainerProposals.createdAt,
                    withdrawnAt: trainerProposals.withdrawnAt,
                    resolvedAt: trainerProposals.resolvedAt,
                    appliedRevision: trainerProposals.appliedRevision,
                    appliedSyncOperationId:
                      trainerProposals.appliedSyncOperationId,
                  })
                  .from(trainerProposals)
                  .where(
                    inArray(trainerProposals.relationshipId, relationshipIds),
                  )
                  .orderBy(
                    asc(trainerProposals.createdAt),
                    asc(trainerProposals.id),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_TRAINER_PROPOSALS + 1);

          if (proposalRows.length > DATA_ACCESS_EXPORT_MAX_TRAINER_PROPOSALS) {
            throw new ValidationRepositoryError(
              'Data export trainer proposal limit exceeded',
              { maxProposals: DATA_ACCESS_EXPORT_MAX_TRAINER_PROPOSALS },
            );
          }

          return {
            relationships: relationshipRows,
            events: eventRows,
            comments: commentRows,
            proposals: proposalRows,
          };
        }),
      'Failed to load trainer collaboration data export projection',
    );
  }
}
