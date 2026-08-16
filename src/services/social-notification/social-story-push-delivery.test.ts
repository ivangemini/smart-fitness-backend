import { describe, expect, it } from 'vitest';

import { createStoryInteractionPushMessage } from './social-story-push-delivery.js';

describe('Story interaction push privacy contract', () => {
  it('keeps externally visible notification copy generic', () => {
    const message = createStoryInteractionPushMessage({
      notificationId: 'notification-123',
      userId: 'owner-456',
      storyId: 'story-789',
    });

    expect({
      title: message.title,
      body: message.body,
      destination: message.destination,
    }).toEqual({
      title: 'Smart Fitness',
      body: 'You have new Story activity.',
      destination: '/social/story/story-789',
    });
  });

  it('contains only delivery identifiers plus generic copy and destination', () => {
    const message = createStoryInteractionPushMessage({
      notificationId: 'notification-123',
      userId: 'owner-456',
      storyId: 'story-789',
    });

    expect(message).toStrictEqual({
      idempotencyKey: 'social_notification:notification-123',
      userId: 'owner-456',
      title: 'Smart Fitness',
      body: 'You have new Story activity.',
      destination: '/social/story/story-789',
    });
  });
});
