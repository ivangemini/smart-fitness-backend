export const STORY_INTERACTION_PUSH_IDEMPOTENCY_PREFIX =
  'social_notification:';
export const STORY_INTERACTION_PUSH_DESTINATION_PREFIX = '/social/story/';

export const storyInteractionPushIdempotencyKey = (
  notificationId: string,
): string => `${STORY_INTERACTION_PUSH_IDEMPOTENCY_PREFIX}${notificationId}`;

export const storyInteractionPushDestination = (storyId: string): string =>
  `${STORY_INTERACTION_PUSH_DESTINATION_PREFIX}${storyId}`;
