import { and, eq, or, sql } from 'drizzle-orm';

import {
  STORY_INTERACTION_PUSH_DESTINATION_PREFIX,
  STORY_INTERACTION_PUSH_IDEMPOTENCY_PREFIX,
} from '../modules/push-delivery/story-interaction-signature.js';
import { pushDeliveryOutbox } from '../schema/push-delivery-outbox.js';
import { BaseRepository } from './base.js';

export class SocialStoryPushDeliveryRepository extends BaseRepository {
  async cancelUndeliveredForUser(userId: string, now: Date): Promise<number> {
    return this.execute(async () => {
      const rows = await this.db
        .update(pushDeliveryOutbox)
        .set({
          status: 'terminal',
          claimToken: null,
          claimLeaseExpiresAt: null,
          providerMessageId: null,
          lastErrorCode: 'preference_disabled',
          deliveredAt: null,
          terminalAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(pushDeliveryOutbox.userId, userId),
            sql`left(${pushDeliveryOutbox.idempotencyKey}, ${STORY_INTERACTION_PUSH_IDEMPOTENCY_PREFIX.length}) = ${STORY_INTERACTION_PUSH_IDEMPOTENCY_PREFIX}`,
            sql`left(${pushDeliveryOutbox.destination}, ${STORY_INTERACTION_PUSH_DESTINATION_PREFIX.length}) = ${STORY_INTERACTION_PUSH_DESTINATION_PREFIX}`,
            or(
              eq(pushDeliveryOutbox.status, 'pending'),
              eq(pushDeliveryOutbox.status, 'retryable'),
              eq(pushDeliveryOutbox.status, 'claimed'),
            ),
          ),
        )
        .returning({ id: pushDeliveryOutbox.id });

      return rows.length;
    }, 'Failed to cancel Story push deliveries after preference disable');
  }
}
