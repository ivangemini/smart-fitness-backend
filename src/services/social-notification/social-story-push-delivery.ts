import type { PushDeliveryMessage } from '../../modules/push-delivery/contracts.js';
import { createPushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import {
  storyInteractionPushDestination,
  storyInteractionPushIdempotencyKey,
} from '../../modules/push-delivery/story-interaction-signature.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import type { SocialNotificationRow } from '../../schema/social-notifications.js';

const STORY_PUSH_TITLE = 'Smart Fitness';
const STORY_PUSH_BODY = 'You have new Story activity.';

export type SocialStoryPushDeliveryOptions = {
  deliveryProviderAvailable?: boolean | undefined;
  now?: () => Date;
};

export const storyPushIdempotencyKey = storyInteractionPushIdempotencyKey;

export const createStoryInteractionPushMessage = (input: {
  notificationId: string;
  userId: string;
  storyId: string;
}): PushDeliveryMessage => ({
  idempotencyKey: storyPushIdempotencyKey(input.notificationId),
  userId: input.userId,
  title: STORY_PUSH_TITLE,
  body: STORY_PUSH_BODY,
  destination: storyInteractionPushDestination(input.storyId),
});

export const enqueueStoryInteractionPush = async (
  repositories: RepositoryLayer,
  notification: SocialNotificationRow,
  storyId: string,
  options: SocialStoryPushDeliveryOptions = {},
): Promise<number> => {
  if (options.deliveryProviderAvailable !== true) return 0;

  const preference =
    await repositories.socialStoryExpansion.getPushPreferenceForDelivery(
      notification.userId,
    );
  if (preference?.interactionPushEnabled !== true) return 0;

  const registrations = await createPushDeviceRegistrationStore(
    repositories.db,
  ).listActiveForUser(notification.userId);
  const now = options.now?.() ?? new Date();
  const message = createStoryInteractionPushMessage({
    notificationId: notification.id,
    userId: notification.userId,
    storyId,
  });

  for (const registration of registrations) {
    await repositories.pushDeliveryOutbox.enqueue({
      deviceId: registration.deviceId,
      message,
      now,
    });
  }

  return registrations.length;
};

export const cancelStoryInteractionPush = async (
  repositories: RepositoryLayer,
  notification: SocialNotificationRow | null,
  now: Date,
): Promise<number> => {
  if (!notification) return 0;

  return repositories.pushDeliveryOutbox.cancelUndelivered({
    userId: notification.userId,
    idempotencyKey: storyPushIdempotencyKey(notification.id),
    errorCode: 'source_removed',
    now,
  });
};
