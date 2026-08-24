import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  trainerRelationshipEvents,
  trainerRelationships,
  type TrainerRelationshipEventRow,
  type TrainerRelationshipRow,
} from '../schema/trainer-collaboration.js';

export type CreateTrainerInvitationRowInput = {
  clientUserId: string;
  trainerUserId: string;
  scopes: string[];
};

export class TrainerCollaborationRepository extends BaseRepository {
  async findOpenPair(
    clientUserId: string,
    trainerUserId: string,
  ): Promise<TrainerRelationshipRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerRelationships)
        .where(
          and(
            eq(trainerRelationships.clientUserId, clientUserId),
            eq(trainerRelationships.trainerUserId, trainerUserId),
            inArray(trainerRelationships.status, ['invited', 'active']),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load open trainer relationship');
  }

  async createInvitation(
    input: CreateTrainerInvitationRowInput,
  ): Promise<TrainerRelationshipRow> {
    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          const [row] = await transaction
            .insert(trainerRelationships)
            .values({
              clientUserId: input.clientUserId,
              trainerUserId: input.trainerUserId,
              scopes: input.scopes,
            })
            .returning();
          if (!row)
            throw new Error('Trainer invitation insert returned no row');
          await transaction.insert(trainerRelationshipEvents).values({
            relationshipId: row.id,
            actorUserId: input.clientUserId,
            eventType: 'invitation_created',
          });
          return row;
        }),
      'Failed to create trainer invitation',
    );
  }

  async listForActor(userId: string): Promise<TrainerRelationshipRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(trainerRelationships)
          .where(
            or(
              eq(trainerRelationships.clientUserId, userId),
              eq(trainerRelationships.trainerUserId, userId),
            ),
          )
          .orderBy(
            desc(trainerRelationships.createdAt),
            desc(trainerRelationships.id),
          )
          .limit(100),
      'Failed to list trainer relationships',
    );
  }

  async getForActor(
    relationshipId: string,
    userId: string,
  ): Promise<TrainerRelationshipRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerRelationships)
        .where(
          and(
            eq(trainerRelationships.id, relationshipId),
            or(
              eq(trainerRelationships.clientUserId, userId),
              eq(trainerRelationships.trainerUserId, userId),
            ),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load trainer relationship');
  }

  async getForActorForUpdate(
    relationshipId: string,
    userId: string,
  ): Promise<TrainerRelationshipRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerRelationships)
        .where(
          and(
            eq(trainerRelationships.id, relationshipId),
            or(
              eq(trainerRelationships.clientUserId, userId),
              eq(trainerRelationships.trainerUserId, userId),
            ),
          ),
        )
        .for('update')
        .limit(1);
      return row ?? null;
    }, 'Failed to lock trainer relationship');
  }

  async acceptInvitation(
    relationshipId: string,
    trainerUserId: string,
    now: Date,
  ): Promise<TrainerRelationshipRow | null> {
    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          const [row] = await transaction
            .update(trainerRelationships)
            .set({ status: 'active', acceptedAt: now, updatedAt: now })
            .where(
              and(
                eq(trainerRelationships.id, relationshipId),
                eq(trainerRelationships.trainerUserId, trainerUserId),
                eq(trainerRelationships.status, 'invited'),
              ),
            )
            .returning();
          if (!row) return null;
          await transaction.insert(trainerRelationshipEvents).values({
            relationshipId: row.id,
            actorUserId: trainerUserId,
            eventType: 'invitation_accepted',
            createdAt: now,
          });
          return row;
        }),
      'Failed to accept trainer invitation',
    );
  }

  async revokeRelationship(
    relationshipId: string,
    actorUserId: string,
    now: Date,
  ): Promise<TrainerRelationshipRow | null> {
    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          const [row] = await transaction
            .update(trainerRelationships)
            .set({
              status: 'revoked',
              revokedAt: now,
              revokedByUserId: actorUserId,
              updatedAt: now,
            })
            .where(
              and(
                eq(trainerRelationships.id, relationshipId),
                or(
                  eq(trainerRelationships.clientUserId, actorUserId),
                  eq(trainerRelationships.trainerUserId, actorUserId),
                ),
                inArray(trainerRelationships.status, ['invited', 'active']),
              ),
            )
            .returning();
          if (!row) return null;
          await transaction.insert(trainerRelationshipEvents).values({
            relationshipId: row.id,
            actorUserId,
            eventType: 'relationship_revoked',
            createdAt: now,
          });
          return row;
        }),
      'Failed to revoke trainer relationship',
    );
  }

  async hasActiveScope(input: {
    relationshipId: string;
    trainerUserId: string;
    clientUserId: string;
    scope: string;
  }): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: trainerRelationships.id })
        .from(trainerRelationships)
        .where(
          and(
            eq(trainerRelationships.id, input.relationshipId),
            eq(trainerRelationships.trainerUserId, input.trainerUserId),
            eq(trainerRelationships.clientUserId, input.clientUserId),
            eq(trainerRelationships.status, 'active'),
            sql`${input.scope} = any(${trainerRelationships.scopes})`,
          ),
        )
        .limit(1);
      return Boolean(row);
    }, 'Failed to authorize trainer relationship scope');
  }

  async listEvents(
    relationshipIds: string[],
  ): Promise<TrainerRelationshipEventRow[]> {
    if (relationshipIds.length === 0) return [];
    return this.execute(
      () =>
        this.db
          .select()
          .from(trainerRelationshipEvents)
          .where(
            inArray(trainerRelationshipEvents.relationshipId, relationshipIds),
          )
          .orderBy(
            trainerRelationshipEvents.createdAt,
            trainerRelationshipEvents.id,
          ),
      'Failed to list trainer relationship events',
    );
  }
}
