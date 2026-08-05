import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertSocialExportBound,
  DATA_ACCESS_EXPORT_MAX_RECEIVED_ENGAGEMENT,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
  type DataAccessExportSocialCounterpartyRecord,
  type DataAccessExportSocialRecords,
  invalidSocialExportData,
} from './data-access-export-social-records.js';
import { parseSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';
import { assertNonEmptyString } from '../lib/repository-errors.js';
import { socialNotifications } from '../schema/social-notifications.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from '../schema/social-graph.js';
import { socialProfiles } from '../schema/social-profiles.js';
import { socialWorkoutComments } from '../schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { socialWorkoutReactions } from '../schema/social-workout-reactions.js';
import { users } from '../schema/users.js';

const SOCIAL_NOTIFICATION_TYPES = new Set([
  'follow_request',
  'follow_accepted',
  'workout_reaction',
  'workout_comment',
]);

const assertCounterpartyId = (
  value: string,
  ownerUserId: string,
  kind: string,
): string => {
  if (value === ownerUserId) throw invalidSocialExportData(kind);
  return value;
};

export class DataAccessExportSocialRepository extends BaseRepository {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportSocialRecords | null> {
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
              userId: socialProfiles.userId,
              username: socialProfiles.username,
              displayName: socialProfiles.displayName,
              avatarUrl: socialProfiles.avatarUrl,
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
            (!profileRow.username.trim() || !profileRow.displayName.trim())
          ) {
            throw invalidSocialExportData('owner_profile');
          }

          const followingRows = await transaction
            .select({
              counterpartyUserId: socialFollows.followedUserId,
              createdAt: socialFollows.createdAt,
            })
            .from(socialFollows)
            .where(eq(socialFollows.followerUserId, ownerUserId))
            .orderBy(
              asc(socialFollows.createdAt),
              asc(socialFollows.followedUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS + 1);
          assertSocialExportBound(
            followingRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
            'maxFollowing',
          );

          const followerRows = await transaction
            .select({
              counterpartyUserId: socialFollows.followerUserId,
              createdAt: socialFollows.createdAt,
            })
            .from(socialFollows)
            .where(eq(socialFollows.followedUserId, ownerUserId))
            .orderBy(
              asc(socialFollows.createdAt),
              asc(socialFollows.followerUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS + 1);
          assertSocialExportBound(
            followerRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
            'maxFollowers',
          );

          const sentRequestRows = await transaction
            .select({
              counterpartyUserId: socialFollowRequests.targetUserId,
              createdAt: socialFollowRequests.createdAt,
              updatedAt: socialFollowRequests.updatedAt,
            })
            .from(socialFollowRequests)
            .where(eq(socialFollowRequests.requesterUserId, ownerUserId))
            .orderBy(
              asc(socialFollowRequests.createdAt),
              asc(socialFollowRequests.targetUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS + 1);
          assertSocialExportBound(
            sentRequestRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
            'maxSentFollowRequests',
          );

          const receivedRequestRows = await transaction
            .select({
              counterpartyUserId: socialFollowRequests.requesterUserId,
              createdAt: socialFollowRequests.createdAt,
              updatedAt: socialFollowRequests.updatedAt,
            })
            .from(socialFollowRequests)
            .where(eq(socialFollowRequests.targetUserId, ownerUserId))
            .orderBy(
              asc(socialFollowRequests.createdAt),
              asc(socialFollowRequests.requesterUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS + 1);
          assertSocialExportBound(
            receivedRequestRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
            'maxReceivedFollowRequests',
          );

          const blockRows = await transaction
            .select({
              counterpartyUserId: socialBlocks.blockedUserId,
              createdAt: socialBlocks.createdAt,
            })
            .from(socialBlocks)
            .where(eq(socialBlocks.blockerUserId, ownerUserId))
            .orderBy(
              asc(socialBlocks.createdAt),
              asc(socialBlocks.blockedUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS + 1);
          assertSocialExportBound(
            blockRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS,
            'maxBlocksByYou',
          );

          const postRows = await transaction
            .select({
              id: socialWorkoutPosts.id,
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

          const reactionRows = await transaction
            .select({
              postId: socialWorkoutReactions.postId,
              createdAt: socialWorkoutReactions.createdAt,
            })
            .from(socialWorkoutReactions)
            .where(eq(socialWorkoutReactions.userId, ownerUserId))
            .orderBy(
              asc(socialWorkoutReactions.createdAt),
              asc(socialWorkoutReactions.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS + 1);
          assertSocialExportBound(
            reactionRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
            'maxAuthoredReactions',
          );

          const commentRows = await transaction
            .select({
              postId: socialWorkoutComments.postId,
              body: socialWorkoutComments.body,
              createdAt: socialWorkoutComments.createdAt,
            })
            .from(socialWorkoutComments)
            .where(eq(socialWorkoutComments.userId, ownerUserId))
            .orderBy(
              asc(socialWorkoutComments.createdAt),
              asc(socialWorkoutComments.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS + 1);
          assertSocialExportBound(
            commentRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
            'maxAuthoredComments',
          );

          const notificationRows = await transaction
            .select({
              actorUserId: socialNotifications.actorUserId,
              type: socialNotifications.type,
              postId: socialNotifications.postId,
              readAt: socialNotifications.readAt,
              createdAt: socialNotifications.createdAt,
            })
            .from(socialNotifications)
            .where(eq(socialNotifications.userId, ownerUserId))
            .orderBy(
              asc(socialNotifications.createdAt),
              asc(socialNotifications.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS + 1);
          assertSocialExportBound(
            notificationRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS,
            'maxNotifications',
          );

          const ownPostIds = postRows.map((post) => post.id);
          const receivedReactionCounts =
            ownPostIds.length === 0
              ? []
              : await transaction
                  .select({
                    postId: socialWorkoutReactions.postId,
                    count: sql<number>`count(*)::int`,
                  })
                  .from(socialWorkoutReactions)
                  .where(
                    and(
                      inArray(socialWorkoutReactions.postId, ownPostIds),
                      ne(socialWorkoutReactions.userId, ownerUserId),
                    ),
                  )
                  .groupBy(socialWorkoutReactions.postId);
          const receivedCommentCounts =
            ownPostIds.length === 0
              ? []
              : await transaction
                  .select({
                    postId: socialWorkoutComments.postId,
                    count: sql<number>`count(*)::int`,
                  })
                  .from(socialWorkoutComments)
                  .where(
                    and(
                      inArray(socialWorkoutComments.postId, ownPostIds),
                      ne(socialWorkoutComments.userId, ownerUserId),
                    ),
                  )
                  .groupBy(socialWorkoutComments.postId);
          const receivedEngagementCount = [
            ...receivedReactionCounts,
            ...receivedCommentCounts,
          ].reduce((total, row) => total + row.count, 0);
          assertSocialExportBound(
            receivedEngagementCount,
            DATA_ACCESS_EXPORT_MAX_RECEIVED_ENGAGEMENT,
            'maxReceivedEngagement',
          );

          const targetPostIds = [
            ...new Set([
              ...reactionRows.map((reaction) => reaction.postId),
              ...commentRows.map((comment) => comment.postId),
              ...notificationRows.flatMap((notification) =>
                notification.postId ? [notification.postId] : [],
              ),
            ]),
          ];
          assertSocialExportBound(
            targetPostIds.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES,
            'maxReferencedPosts',
          );
          const targetPostRows =
            targetPostIds.length === 0
              ? []
              : await transaction
                  .select({
                    id: socialWorkoutPosts.id,
                    userId: socialWorkoutPosts.userId,
                    createdAt: socialWorkoutPosts.createdAt,
                  })
                  .from(socialWorkoutPosts)
                  .where(inArray(socialWorkoutPosts.id, targetPostIds))
                  .orderBy(
                    asc(socialWorkoutPosts.createdAt),
                    asc(socialWorkoutPosts.id),
                  )
                  .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES + 1);
          if (targetPostRows.length !== targetPostIds.length) {
            throw invalidSocialExportData('referenced_post');
          }
          const targetPostById = new Map(
            targetPostRows.map((post) => [post.id, post]),
          );

          const counterpartyUserIds = [
            ...new Set([
              ...followingRows.map((row) =>
                assertCounterpartyId(
                  row.counterpartyUserId,
                  ownerUserId,
                  'following',
                ),
              ),
              ...followerRows.map((row) =>
                assertCounterpartyId(
                  row.counterpartyUserId,
                  ownerUserId,
                  'follower',
                ),
              ),
              ...sentRequestRows.map((row) =>
                assertCounterpartyId(
                  row.counterpartyUserId,
                  ownerUserId,
                  'sent_follow_request',
                ),
              ),
              ...receivedRequestRows.map((row) =>
                assertCounterpartyId(
                  row.counterpartyUserId,
                  ownerUserId,
                  'received_follow_request',
                ),
              ),
              ...blockRows.map((row) =>
                assertCounterpartyId(
                  row.counterpartyUserId,
                  ownerUserId,
                  'block',
                ),
              ),
              ...targetPostRows.map((post) => post.userId),
              ...notificationRows.map((notification) =>
                assertCounterpartyId(
                  notification.actorUserId,
                  ownerUserId,
                  'notification',
                ),
              ),
            ]),
          ];
          assertSocialExportBound(
            counterpartyUserIds.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES,
            'maxCounterpartyProfiles',
          );
          const counterpartyProfileRows =
            counterpartyUserIds.length === 0
              ? []
              : await transaction
                  .select({
                    userId: socialProfiles.userId,
                    username: socialProfiles.username,
                    displayName: socialProfiles.displayName,
                  })
                  .from(socialProfiles)
                  .innerJoin(users, eq(users.id, socialProfiles.userId))
                  .where(
                    and(
                      inArray(socialProfiles.userId, counterpartyUserIds),
                      isNull(users.deletedAt),
                    ),
                  )
                  .orderBy(asc(socialProfiles.userId))
                  .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES + 1);
          assertSocialExportBound(
            counterpartyProfileRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_PROFILES,
            'maxCounterpartyProfiles',
          );
          const counterpartyByUserId = new Map<
            string,
            DataAccessExportSocialCounterpartyRecord
          >();
          for (const row of counterpartyProfileRows) {
            if (!row.username.trim() || !row.displayName.trim()) {
              throw invalidSocialExportData('counterparty_profile');
            }
            counterpartyByUserId.set(row.userId, {
              username: row.username,
              displayName: row.displayName,
            });
          }
          if (profileRow) {
            counterpartyByUserId.set(ownerUserId, {
              username: profileRow.username,
              displayName: profileRow.displayName,
            });
          }
          const counterparty = (id: string) =>
            counterpartyByUserId.get(id) ?? null;
          const relationship = <
            T extends { counterpartyUserId: string; createdAt: Date },
          >(
            row: T,
          ) => ({
            counterparty: counterparty(row.counterpartyUserId),
            createdAt: row.createdAt,
          });

          const reactionCountByPostId = new Map(
            receivedReactionCounts.map((row) => [row.postId, row.count]),
          );
          const commentCountByPostId = new Map(
            receivedCommentCounts.map((row) => [row.postId, row.count]),
          );

          const resolveTargetPost = (postId: string) => {
            const post = targetPostById.get(postId);
            if (!post) throw invalidSocialExportData('referenced_post');
            return post;
          };

          return {
            profile: profileRow
              ? {
                  username: profileRow.username,
                  displayName: profileRow.displayName,
                  avatarUrl: profileRow.avatarUrl,
                  bio: profileRow.bio,
                  visibility: profileRow.visibility,
                  createdAt: profileRow.createdAt,
                  updatedAt: profileRow.updatedAt,
                }
              : null,
            following: followingRows.map(relationship),
            followers: followerRows.map(relationship),
            sentFollowRequests: sentRequestRows.map((row) => ({
              ...relationship(row),
              updatedAt: row.updatedAt,
            })),
            receivedFollowRequests: receivedRequestRows.map((row) => ({
              ...relationship(row),
              updatedAt: row.updatedAt,
            })),
            blocksByYou: blockRows.map(relationship),
            authoredPosts: postRows.map((post) => ({
              snapshot: parseSocialWorkoutSnapshot(post.snapshot),
              caption: post.caption,
              receivedReactionCount: reactionCountByPostId.get(post.id) ?? 0,
              receivedCommentCount: commentCountByPostId.get(post.id) ?? 0,
              createdAt: post.createdAt,
            })),
            authoredReactions: reactionRows.map((reaction) => {
              const post = resolveTargetPost(reaction.postId);
              return {
                targetPostAuthor: counterparty(post.userId),
                targetPostCreatedAt: post.createdAt,
                createdAt: reaction.createdAt,
              };
            }),
            authoredComments: commentRows.map((comment) => {
              if (!comment.body.trim()) {
                throw invalidSocialExportData('authored_comment');
              }
              const post = resolveTargetPost(comment.postId);
              return {
                targetPostAuthor: counterparty(post.userId),
                targetPostCreatedAt: post.createdAt,
                body: comment.body,
                createdAt: comment.createdAt,
              };
            }),
            notifications: notificationRows.map((notification) => {
              if (!SOCIAL_NOTIFICATION_TYPES.has(notification.type)) {
                throw invalidSocialExportData('notification');
              }
              const targetPost = notification.postId
                ? resolveTargetPost(notification.postId)
                : null;
              return {
                actor: counterparty(notification.actorUserId),
                type: notification.type,
                targetPostCreatedAt: targetPost?.createdAt ?? null,
                readAt: notification.readAt,
                createdAt: notification.createdAt,
              };
            }),
          };
        }),
      'Failed to load data export social projection',
    );
  }
}
