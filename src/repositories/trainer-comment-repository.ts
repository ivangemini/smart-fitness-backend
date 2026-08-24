import { and, asc, eq } from 'drizzle-orm';

import {
  trainerComments,
  type TrainerCommentRow,
} from '../schema/trainer-comments.js';
import { BaseRepository } from './base.js';

export class TrainerCommentRepository extends BaseRepository {
  async getByIdempotencyKey(
    relationshipId: string,
    trainerUserId: string,
    idempotencyKey: string,
  ): Promise<TrainerCommentRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(trainerComments)
        .where(
          and(
            eq(trainerComments.relationshipId, relationshipId),
            eq(trainerComments.trainerUserId, trainerUserId),
            eq(trainerComments.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent trainer comment');
  }

  async create(input: {
    relationshipId: string;
    trainerUserId: string;
    clientUserId: string;
    body: string;
    idempotencyKey: string;
  }): Promise<TrainerCommentRow> {
    return this.execute(async () => {
      const existing = await this.getByIdempotencyKey(
        input.relationshipId,
        input.trainerUserId,
        input.idempotencyKey,
      );
      if (existing) return existing;

      const [row] = await this.db
        .insert(trainerComments)
        .values(input)
        .onConflictDoNothing({
          target: [
            trainerComments.relationshipId,
            trainerComments.trainerUserId,
            trainerComments.idempotencyKey,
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
        throw new Error('Trainer comment insert returned no replayable row');
      }
      return replayed;
    }, 'Failed to create trainer comment');
  }

  async listByRelationship(
    relationshipId: string,
    limit = 100,
  ): Promise<TrainerCommentRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(trainerComments)
          .where(eq(trainerComments.relationshipId, relationshipId))
          .orderBy(asc(trainerComments.createdAt), asc(trainerComments.id))
          .limit(limit),
      'Failed to list trainer comments',
    );
  }
}
