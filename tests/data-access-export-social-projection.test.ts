import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-projection.js';
import {
  assertSocialExportBound,
  type DataAccessExportSocialRecords,
} from '../src/repositories/data-access-export-social-records.js';
import { parseSocialWorkoutSnapshot } from '../src/repositories/data-access-export-social-snapshot-parser.js';

const at = (value: string) => new Date(value);

describe('data access export social projection', () => {
  it('strictly parses an allowlisted workout snapshot', () => {
    expect(
      parseSocialWorkoutSnapshot({
        schemaVersion: 1,
        title: 'Upper body',
        durationMinutes: 55,
        exercises: [
          {
            name: 'Bench Press',
            sets: [{ weight: 80, reps: 8, rpe: 8.5 }],
          },
        ],
        totalVolume: 640,
      }),
    ).toEqual({
      title: 'Upper body',
      durationMinutes: 55,
      exercises: [
        {
          name: 'Bench Press',
          sets: [{ weight: 80, reps: 8, rpe: 8.5 }],
        },
      ],
      totalVolume: 640,
    });
  });

  it('fails closed on malformed or extended snapshots', () => {
    expect(() =>
      parseSocialWorkoutSnapshot({
        schemaVersion: 1,
        title: 'Workout',
        privateSourceSessionId: 'must-not-export',
      }),
    ).toThrow(ValidationRepositoryError);
    expect(() =>
      parseSocialWorkoutSnapshot({ schemaVersion: 2, title: 'Workout' }),
    ).toThrow(ValidationRepositoryError);
  });

  it('serializes only the public social export contract', () => {
    const records: DataAccessExportSocialRecords = {
      profile: {
        username: 'owner_user',
        displayName: 'Owner User',
        avatarUrl: 'https://example.com/owner-avatar.png',
        bio: 'Owner bio',
        visibility: 'private',
        createdAt: at('2026-08-01T10:00:00.000Z'),
        updatedAt: at('2026-08-02T10:00:00.000Z'),
      },
      following: [
        {
          counterparty: {
            username: 'followed_user',
            displayName: 'Followed User',
          },
          createdAt: at('2026-08-03T10:00:00.000Z'),
        },
      ],
      followers: [],
      sentFollowRequests: [],
      receivedFollowRequests: [],
      blocksByYou: [],
      authoredPosts: [
        {
          snapshot: {
            title: 'Upper body',
            durationMinutes: 55,
            exercises: [
              {
                name: 'Bench Press',
                sets: [{ weight: 80, reps: 8, rpe: 8.5 }],
              },
            ],
            totalVolume: 640,
          },
          caption: 'Strong session',
          receivedReactionCount: 2,
          receivedCommentCount: 1,
          createdAt: at('2026-08-04T10:00:00.000Z'),
        },
      ],
      authoredReactions: [],
      authoredComments: [],
      notifications: [],
    };

    expect(projectDataAccessExportSocial(records)).toEqual({
      schemaVersion: 1,
      surfaceId: 'social_relationships_and_account_activity',
      profile: {
        username: 'owner_user',
        displayName: 'Owner User',
        avatarUrl: 'https://example.com/owner-avatar.png',
        bio: 'Owner bio',
        visibility: 'private',
        createdAt: '2026-08-01T10:00:00.000Z',
        updatedAt: '2026-08-02T10:00:00.000Z',
      },
      following: [
        {
          counterparty: {
            username: 'followed_user',
            displayName: 'Followed User',
          },
          createdAt: '2026-08-03T10:00:00.000Z',
        },
      ],
      followers: [],
      sentFollowRequests: [],
      receivedFollowRequests: [],
      blocksByYou: [],
      authoredPosts: [
        {
          title: 'Upper body',
          durationMinutes: 55,
          exercises: [
            {
              name: 'Bench Press',
              sets: [{ weight: 80, reps: 8, rpe: 8.5 }],
            },
          ],
          totalVolume: 640,
          caption: 'Strong session',
          receivedReactionCount: 2,
          receivedCommentCount: 1,
          createdAt: '2026-08-04T10:00:00.000Z',
        },
      ],
      authoredReactions: [],
      authoredComments: [],
      notifications: [],
    });
  });

  it('fails closed when a source bound is exceeded', () => {
    expect(() => assertSocialExportBound(2, 1, 'maxFollowing')).toThrow(
      ValidationRepositoryError,
    );
  });
});
