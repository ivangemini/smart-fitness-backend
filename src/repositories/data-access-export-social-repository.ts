import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertSocialExportBound,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS,
  type DataAccessExportSocialOwnedContentRecords,
  invalidSocialExportData,
} from './data-access-export-social-records.js';
import { parseSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';
import { assertNonEmptyString } from '../lib/repository-errors.js';
import { socialProfiles } from '../schema/social-profiles.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { users } from '../schema/users.js';

export class DataAccessExportSocialOwnedContentRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportSocialOwnedContentRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`set transaction isolation level repeatable read read only`,
          );

          const [owner] = await transaction
            .select({ activeOwner: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const [profileRow] = await transaction
            .select({
              username: socialProfiles.username,
              displayName: socialProfiles.displayName,
              bio: socialProfiles.bio,
              visibility: socialProfiles.visibility,
              createdAt: socialProfiles.createdAt,
              updatedAt: socialProfiles.updatedAt,
            })
            .from(socialProfiles)
            .where(eq(socialProfiles.userId, ownerUserId))
            .limit(1);
          if (
            profileRow &&
            (!profileRow.username.trim() ||
              !profileRow.displayName.trim() ||
              !['public', 'private'].includes(profileRow.visibility))
          ) {
            throw invalidSocialExportData('owner_profile');
          }

          const postRows = await transaction
            .select({
              snapshotVersion: socialWorkoutPosts.snapshotVersion,
              snapshot: socialWorkoutPosts.snapshot,
              caption: socialWorkoutPosts.caption,
              createdAt: socialWorkoutPosts.createdAt,
            })
            .from(socialWorkoutPosts)
            .where(
              and(
                eq(socialWorkoutPosts.userId, ownerUserId),
                isNull(socialWorkoutPosts.deletedAt),
              ),
            )
            .orderBy(
              asc(socialWorkoutPosts.createdAt),
              asc(socialWorkoutPosts.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS + 1);
          assertSocialExportBound(
            postRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS,
            'maxAuthoredPosts',
          );

          return {
            profile: profileRow
              ? {
                  username: profileRow.username,
                  displayName: profileRow.displayName,
                  bio: profileRow.bio,
                  visibility: profileRow.visibility,
                  createdAt: profileRow.createdAt,
                  updatedAt: profileRow.updatedAt,
                }
              : null,
            authoredPosts: postRows.map((post) => {
              if (post.snapshotVersion !== 1) {
                throw invalidSocialExportData('workout_post_snapshot');
              }
              return {
                snapshot: parseSocialWorkoutSnapshot(post.snapshot),
                caption: post.caption,
                createdAt: post.createdAt,
              };
            }),
          };
        }),
      'Failed to load Social owned-content export source',
    );
  }
}
