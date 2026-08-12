import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
  projectDataAccessExportSocial,
} from '../src/privacy/data-access-export-social-complete-projection.js';

describe('complete Social data-access export projection', () => {
  it('serializes only reviewed owner-facing fields', () => {
    const createdAt = new Date('2026-08-08T00:00:00.000Z');
    const updatedAt = new Date('2026-08-08T00:01:00.000Z');
    const expiresAt = new Date('2026-08-09T00:00:00.000Z');
    const viewedAt = new Date('2026-08-08T00:02:00.000Z');
    const likedAt = new Date('2026-08-08T00:03:00.000Z');
    const reactedAt = new Date('2026-08-08T00:04:00.000Z');
    const reactionUpdatedAt = new Date('2026-08-08T00:05:00.000Z');
    const projection = projectDataAccessExportSocial({
      profile: {
        username: 'owner_user',
        displayName: 'Owner',
        bio: 'bio',
        visibility: 'private',
        createdAt,
        updatedAt,
      },
      authoredPosts: [
        {
          snapshot: { schemaVersion: 1, title: 'Session' },
          caption: 'caption',
          createdAt,
        },
      ],
      authoredStories: [
        {
          caption: 'story caption',
          overlay: { text: 'New PR', placement: 'center' },
          audience: 'close_friends',
          createdAt,
          expiresAt,
          archivedAt: updatedAt,
        },
      ],
      storyViews: [{ viewedAt }],
      authoredStoryLikes: [{ createdAt: likedAt }],
      authoredStoryReactions: [
        {
          reaction: 'strong',
          createdAt: reactedAt,
          updatedAt: reactionUpdatedAt,
        },
      ],
      storyCloseFriends: [{ createdAt }],
      authoredStoryReplies: [{ body: 'Nice work', createdAt }],
      storyHighlights: [
        { title: 'Leg days', createdAt, updatedAt: reactionUpdatedAt },
      ],
      storyHighlightItems: [{ position: 0, addedAt: updatedAt }],
      storyPushPreference: {
        interactionPushEnabled: true,
        updatedAt: reactionUpdatedAt,
      },
      outgoingFollows: [{ createdAt }],
      outgoingFollowRequests: [{ createdAt, updatedAt }],
      outgoingBlocks: [{ createdAt }],
      authoredReactions: [{ createdAt }],
      authoredComments: [{ body: 'comment', createdAt }],
    });

    expect(projection).toEqual({
      schemaVersion: DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION,
      surfaceId: DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
      profile: {
        username: 'owner_user',
        displayName: 'Owner',
        bio: 'bio',
        visibility: 'private',
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      },
      authoredPosts: [
        {
          workout: { schemaVersion: 1, title: 'Session' },
          caption: 'caption',
          createdAt: createdAt.toISOString(),
        },
      ],
      authoredStories: [
        {
          caption: 'story caption',
          overlay: { text: 'New PR', placement: 'center' },
          audience: 'close_friends',
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          archivedAt: updatedAt.toISOString(),
        },
      ],
      storyViews: [{ viewedAt: viewedAt.toISOString() }],
      authoredStoryLikes: [{ createdAt: likedAt.toISOString() }],
      authoredStoryReactions: [
        {
          reaction: 'strong',
          createdAt: reactedAt.toISOString(),
          updatedAt: reactionUpdatedAt.toISOString(),
        },
      ],
      storyCloseFriends: [{ createdAt: createdAt.toISOString() }],
      authoredStoryReplies: [
        { body: 'Nice work', createdAt: createdAt.toISOString() },
      ],
      storyHighlights: [
        {
          title: 'Leg days',
          createdAt: createdAt.toISOString(),
          updatedAt: reactionUpdatedAt.toISOString(),
        },
      ],
      storyHighlightItems: [{ position: 0, addedAt: updatedAt.toISOString() }],
      storyPushPreference: {
        interactionPushEnabled: true,
        effectiveEnabled: false,
        updatedAt: reactionUpdatedAt.toISOString(),
      },
      outgoingFollows: [
        { direction: 'outgoing', createdAt: createdAt.toISOString() },
      ],
      outgoingFollowRequests: [
        {
          direction: 'outgoing',
          createdAt: createdAt.toISOString(),
          updatedAt: updatedAt.toISOString(),
        },
      ],
      outgoingBlocks: [{ createdAt: createdAt.toISOString() }],
      authoredReactions: [{ createdAt: createdAt.toISOString() }],
      authoredComments: [
        { body: 'comment', createdAt: createdAt.toISOString() },
      ],
    });
    expect(JSON.stringify(projection)).not.toMatch(
      /userId|postId|storyId|idempotency|counterpart|avatar|mediaAsset|target/i,
    );
  });
});
