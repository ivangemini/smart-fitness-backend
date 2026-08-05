import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportSocialOwnedContent } from '../src/privacy/data-access-export-social-projection.js';
import {
  assertSocialExportBound,
  type DataAccessExportSocialOwnedContentRecords,
} from '../src/repositories/data-access-export-social-records.js';
import { parseSocialWorkoutSnapshot } from '../src/repositories/data-access-export-social-snapshot-parser.js';

const at = (value: string) => new Date(value);

describe('data access export Social owned-content source', () => {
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

  it('serializes only audited own-profile and own-post values', () => {
    const records: DataAccessExportSocialOwnedContentRecords = {
      profile: {
        username: 'owner_user',
        displayName: 'Owner User',
        bio: 'Owner bio',
        visibility: 'private',
        createdAt: at('2026-08-01T10:00:00.000Z'),
        updatedAt: at('2026-08-02T10:00:00.000Z'),
      },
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
          createdAt: at('2026-08-04T10:00:00.000Z'),
        },
      ],
    };

    expect(projectDataAccessExportSocialOwnedContent(records)).toEqual({
      schemaVersion: 1,
      sourceId: 'social_profile_and_authored_posts',
      fullSurfaceProjectionAllowed: false,
      profile: {
        username: 'owner_user',
        displayName: 'Owner User',
        bio: 'Owner bio',
        visibility: 'private',
        createdAt: '2026-08-01T10:00:00.000Z',
        updatedAt: '2026-08-02T10:00:00.000Z',
      },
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
          createdAt: '2026-08-04T10:00:00.000Z',
        },
      ],
    });
  });

  it('fails closed when a source bound is exceeded', () => {
    expect(() => assertSocialExportBound(2, 1, 'maxAuthoredPosts')).toThrow(
      ValidationRepositoryError,
    );
  });
});
