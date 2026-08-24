import { and, desc, eq } from 'drizzle-orm';

import {
  trainerProposals,
  type TrainerProposalRow,
  type TrainerWorkoutTemplateMetadataPatch,
  type TrainerWorkoutTemplateMetadataSnapshot,
} from '../schema/trainer-proposals.js';
import { BaseRepository } from './base.js';

export class TrainerProposalRepository extends BaseRepository {
  async getByIdempotencyKey(
    relationshipId: string,
    trainerUserId: string,
    idempotencyKey: string,
  ): Promise<TrainerProposalRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerProposals)
        .where(
          and(
            eq(trainerProposals.relationshipId, relationshipId),
            eq(trainerProposals.trainerUserId, trainerUserId),
            eq(trainerProposals.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent trainer proposal');
  }

  async getForClientForUpdate(input: {
    proposalId: string;
    relationshipId: string;
    clientUserId: string;
  }): Promise<TrainerProposalRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerProposals)
        .where(
          and(
            eq(trainerProposals.id, input.proposalId),
            eq(trainerProposals.relationshipId, input.relationshipId),
            eq(trainerProposals.clientUserId, input.clientUserId),
          ),
        )
        .for('update')
        .limit(1);
      return row ?? null;
    }, 'Failed to lock client trainer proposal');
  }

  async create(input: {
    relationshipId: string;
    trainerUserId: string;
    clientUserId: string;
    proposalType: 'workout_template_metadata_patch';
    targetType: 'workout_template';
    targetId: string;
    targetRevision: bigint;
    beforeSnapshot: TrainerWorkoutTemplateMetadataSnapshot;
    patch: TrainerWorkoutTemplateMetadataPatch;
    message: string | null;
    idempotencyKey: string;
  }): Promise<TrainerProposalRow> {
    return this.execute(async () => {
      const existing = await this.getByIdempotencyKey(
        input.relationshipId,
        input.trainerUserId,
        input.idempotencyKey,
      );
      if (existing) return existing;

      const [row] = await this.db
        .insert(trainerProposals)
        .values(input)
        .onConflictDoNothing({
          target: [
            trainerProposals.relationshipId,
            trainerProposals.trainerUserId,
            trainerProposals.idempotencyKey,
          ],
        })
        .returning();
      if (row) return row;

      const replayed = await this.getByIdempotencyKey(
        input.relationshipId,
        input.trainerUserId,
        input.idempotencyKey,
      );
      if (!replayed) {
        throw new Error('Trainer proposal insert returned no replayable row');
      }
      return replayed;
    }, 'Failed to create trainer proposal');
  }

  async listByRelationship(
    relationshipId: string,
    limit = 100,
  ): Promise<TrainerProposalRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(trainerProposals)
          .where(eq(trainerProposals.relationshipId, relationshipId))
          .orderBy(desc(trainerProposals.createdAt), desc(trainerProposals.id))
          .limit(limit),
      'Failed to list trainer proposals',
    );
  }

  async withdraw(input: {
    proposalId: string;
    relationshipId: string;
    trainerUserId: string;
    withdrawnAt: Date;
  }): Promise<TrainerProposalRow | null> {
    return this.execute(async () => {
      const [existing] = await this.db
        .select()
        .from(trainerProposals)
        .where(
          and(
            eq(trainerProposals.id, input.proposalId),
            eq(trainerProposals.relationshipId, input.relationshipId),
            eq(trainerProposals.trainerUserId, input.trainerUserId),
          ),
        )
        .limit(1);
      if (!existing) return null;
      if (existing.status === 'withdrawn') return existing;

      const [row] = await this.db
        .update(trainerProposals)
        .set({ status: 'withdrawn', withdrawnAt: input.withdrawnAt })
        .where(
          and(
            eq(trainerProposals.id, input.proposalId),
            eq(trainerProposals.relationshipId, input.relationshipId),
            eq(trainerProposals.trainerUserId, input.trainerUserId),
            eq(trainerProposals.status, 'pending'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to withdraw trainer proposal');
  }

  async markRejected(input: {
    proposalId: string;
    relationshipId: string;
    clientUserId: string;
    resolvedAt: Date;
  }): Promise<TrainerProposalRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(trainerProposals)
        .set({ status: 'rejected', resolvedAt: input.resolvedAt })
        .where(
          and(
            eq(trainerProposals.id, input.proposalId),
            eq(trainerProposals.relationshipId, input.relationshipId),
            eq(trainerProposals.clientUserId, input.clientUserId),
            eq(trainerProposals.status, 'pending'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to reject trainer proposal');
  }

  async markApplied(input: {
    proposalId: string;
    relationshipId: string;
    clientUserId: string;
    resolvedAt: Date;
    appliedRevision: number;
    appliedSyncOperationId: string;
  }): Promise<TrainerProposalRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(trainerProposals)
        .set({
          status: 'applied',
          resolvedAt: input.resolvedAt,
          appliedRevision: BigInt(input.appliedRevision),
          appliedSyncOperationId: input.appliedSyncOperationId,
        })
        .where(
          and(
            eq(trainerProposals.id, input.proposalId),
            eq(trainerProposals.relationshipId, input.relationshipId),
            eq(trainerProposals.clientUserId, input.clientUserId),
            eq(trainerProposals.status, 'pending'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to mark trainer proposal applied');
  }
}
