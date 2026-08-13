import { and, asc, eq, exists, gt, isNull, notExists, or } from 'drizzle-orm';

import { DataAccessExportRepositoryBase } from './data-access-export-repository-base.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_CLOSE_FRIENDS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHT_ITEMS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REACTIONS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REPLIES,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS,
  type DataAccessExportSocialCompleteRecords,
} from './data-access-export-social-complete-records.js';
import {
  assertSocialExportBound,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS,
  invalidSocialExportData,
} from './data-access-export-social-records.js';
import { parseSocialWorkoutSnapshot } from './data-access-export-social-snapshot-parser.js';
import {
  postIsNotModerationRestricted,
  profileIsNotModerationRestricted,
} from './social-moderation-visibility.js';
import { assertNonEmptyString } from '../lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
} from '../privacy/data-access-export-social-activity-source-plan.js';
import { DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS } from '../privacy/data-access-export-social-block-source-plan.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS,
} from '../privacy/data-access-export-social-relationship-source-plan.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from '../schema/social-graph.js';
import { socialProfiles } from '../schema/social-profiles.js';
import { socialStoryLikes } from '../schema/social-story-likes.js';
import { socialStoryReactions } from '../schema/social-story-reactions.js';
import {
  socialStoryCloseFriends,
  socialStoryHighlightItems,
  socialStoryHighlights,
  socialStoryPushPreferences,
  socialStoryReplies,
} from '../schema/social-story-expansion.js';
import { socialStories, socialStoryViews } from '../schema/social-stories.js';
import { socialWorkoutComments } from '../schema/social-workout-comments.js';
import { socialWorkoutPosts } from '../schema/social-workout-posts.js';
import { socialWorkoutReactions } from '../schema/social-workout-reactions.js';
import { users } from '../schema/users.js';

export class DataAccessExportSocialCompleteRepository extends DataAccessExportRepositoryBase {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportSocialCompleteRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');
    const exportNow = new Date();

    return this.execute(
      () =>
        this.inDataAccessExportSnapshot(async (transaction) => {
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

          const storyRows = await transaction
            .select({
              caption: socialStories.caption,
              overlayText: socialStories.overlayText,
              overlayPlacement: socialStories.overlayPlacement,
              audience: socialStories.audience,
              createdAt: socialStories.createdAt,
              expiresAt: socialStories.expiresAt,
              archivedAt: socialStories.archivedAt,
            })
            .from(socialStories)
            .where(
              and(
                eq(socialStories.userId, ownerUserId),
                isNull(socialStories.deletedAt),
              ),
            )
            .orderBy(asc(socialStories.createdAt), asc(socialStories.id))
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES + 1);
          assertSocialExportBound(
            storyRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORIES,
            'maxAuthoredStories',
          );

          const storyViewRows = await transaction
            .select({ viewedAt: socialStoryViews.viewedAt })
            .from(socialStoryViews)
            .where(eq(socialStoryViews.viewerUserId, ownerUserId))
            .orderBy(
              asc(socialStoryViews.viewedAt),
              asc(socialStoryViews.storyId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS + 1);
          assertSocialExportBound(
            storyViewRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_VIEWS,
            'maxStoryViews',
          );

          const activeFollow = exists(
            transaction
              .select({ id: socialFollows.id })
              .from(socialFollows)
              .where(
                and(
                  eq(socialFollows.followerUserId, ownerUserId),
                  eq(socialFollows.followedUserId, socialStories.userId),
                ),
              ),
          );
          const activeCloseFriend = exists(
            transaction
              .select({ ownerUserId: socialStoryCloseFriends.ownerUserId })
              .from(socialStoryCloseFriends)
              .where(
                and(
                  eq(socialStoryCloseFriends.ownerUserId, socialStories.userId),
                  eq(socialStoryCloseFriends.memberUserId, ownerUserId),
                ),
              ),
          );
          const readableStoryTarget = and(
            isNull(socialStories.deletedAt),
            isNull(socialStories.archivedAt),
            gt(socialStories.expiresAt, exportNow),
            profileIsNotModerationRestricted(transaction, socialStories.userId),
            notExists(
              transaction
                .select({ id: socialBlocks.id })
                .from(socialBlocks)
                .where(
                  and(
                    eq(socialBlocks.blockerUserId, ownerUserId),
                    eq(socialBlocks.blockedUserId, socialStories.userId),
                  ),
                ),
            ),
            notExists(
              transaction
                .select({ id: socialBlocks.id })
                .from(socialBlocks)
                .where(
                  and(
                    eq(socialBlocks.blockerUserId, socialStories.userId),
                    eq(socialBlocks.blockedUserId, ownerUserId),
                  ),
                ),
            ),
            or(
              eq(socialStories.userId, ownerUserId),
              and(eq(socialStories.audience, 'following'), activeFollow),
              and(
                eq(socialStories.audience, 'close_friends'),
                activeFollow,
                activeCloseFriend,
              ),
            ),
          );

          const storyLikeRows = await transaction
            .select({ createdAt: socialStoryLikes.createdAt })
            .from(socialStoryLikes)
            .innerJoin(
              socialStories,
              eq(socialStoryLikes.storyId, socialStories.id),
            )
            .where(
              and(
                eq(socialStoryLikes.userId, ownerUserId),
                readableStoryTarget,
              ),
            )
            .orderBy(asc(socialStoryLikes.createdAt), asc(socialStoryLikes.id))
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES + 1);
          assertSocialExportBound(
            storyLikeRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES,
            'maxAuthoredStoryLikes',
          );

          const storyReactionRows = await transaction
            .select({
              reaction: socialStoryReactions.reaction,
              createdAt: socialStoryReactions.createdAt,
              updatedAt: socialStoryReactions.updatedAt,
            })
            .from(socialStoryReactions)
            .innerJoin(
              socialStories,
              eq(socialStoryReactions.storyId, socialStories.id),
            )
            .where(
              and(
                eq(socialStoryReactions.userId, ownerUserId),
                readableStoryTarget,
              ),
            )
            .orderBy(
              asc(socialStoryReactions.createdAt),
              asc(socialStoryReactions.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REACTIONS + 1);
          assertSocialExportBound(
            storyReactionRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REACTIONS,
            'maxAuthoredStoryReactions',
          );

          const closeFriendRows = await transaction
            .select({ createdAt: socialStoryCloseFriends.createdAt })
            .from(socialStoryCloseFriends)
            .where(eq(socialStoryCloseFriends.ownerUserId, ownerUserId))
            .orderBy(
              asc(socialStoryCloseFriends.createdAt),
              asc(socialStoryCloseFriends.memberUserId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_CLOSE_FRIENDS + 1);
          assertSocialExportBound(
            closeFriendRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_CLOSE_FRIENDS,
            'maxStoryCloseFriends',
          );

          const storyReplyRows = await transaction
            .select({
              body: socialStoryReplies.body,
              createdAt: socialStoryReplies.createdAt,
            })
            .from(socialStoryReplies)
            .where(
              and(
                eq(socialStoryReplies.authorUserId, ownerUserId),
                isNull(socialStoryReplies.deletedAt),
              ),
            )
            .orderBy(
              asc(socialStoryReplies.createdAt),
              asc(socialStoryReplies.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REPLIES + 1);
          assertSocialExportBound(
            storyReplyRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_REPLIES,
            'maxAuthoredStoryReplies',
          );

          const highlightRows = await transaction
            .select({
              title: socialStoryHighlights.title,
              createdAt: socialStoryHighlights.createdAt,
              updatedAt: socialStoryHighlights.updatedAt,
            })
            .from(socialStoryHighlights)
            .where(eq(socialStoryHighlights.userId, ownerUserId))
            .orderBy(
              asc(socialStoryHighlights.createdAt),
              asc(socialStoryHighlights.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHTS + 1);
          assertSocialExportBound(
            highlightRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHTS,
            'maxStoryHighlights',
          );

          const highlightItemRows = await transaction
            .select({
              position: socialStoryHighlightItems.position,
              addedAt: socialStoryHighlightItems.addedAt,
            })
            .from(socialStoryHighlightItems)
            .innerJoin(
              socialStoryHighlights,
              eq(
                socialStoryHighlightItems.highlightId,
                socialStoryHighlights.id,
              ),
            )
            .where(eq(socialStoryHighlights.userId, ownerUserId))
            .orderBy(
              asc(socialStoryHighlightItems.addedAt),
              asc(socialStoryHighlightItems.highlightId),
              asc(socialStoryHighlightItems.position),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHT_ITEMS + 1);
          assertSocialExportBound(
            highlightItemRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_HIGHLIGHT_ITEMS,
            'maxStoryHighlightItems',
          );

          const [pushPreferenceRow] = await transaction
            .select({
              interactionPushEnabled:
                socialStoryPushPreferences.interactionPushEnabled,
              updatedAt: socialStoryPushPreferences.updatedAt,
            })
            .from(socialStoryPushPreferences)
            .where(eq(socialStoryPushPreferences.userId, ownerUserId))
            .limit(1);

          const followRows = await transaction
            .select({ createdAt: socialFollows.createdAt })
            .from(socialFollows)
            .where(eq(socialFollows.followerUserId, ownerUserId))
            .orderBy(asc(socialFollows.createdAt), asc(socialFollows.id))
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS + 1);
          assertSocialExportBound(
            followRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS,
            'maxOutgoingFollows',
          );

          const followRequestRows = await transaction
            .select({
              createdAt: socialFollowRequests.createdAt,
              updatedAt: socialFollowRequests.updatedAt,
            })
            .from(socialFollowRequests)
            .where(eq(socialFollowRequests.requesterUserId, ownerUserId))
            .orderBy(
              asc(socialFollowRequests.createdAt),
              asc(socialFollowRequests.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS + 1);
          assertSocialExportBound(
            followRequestRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS,
            'maxOutgoingFollowRequests',
          );

          const blockRows = await transaction
            .select({ createdAt: socialBlocks.createdAt })
            .from(socialBlocks)
            .where(eq(socialBlocks.blockerUserId, ownerUserId))
            .orderBy(asc(socialBlocks.createdAt), asc(socialBlocks.id))
            .limit(DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS + 1);
          assertSocialExportBound(
            blockRows.length,
            DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS,
            'maxOutgoingBlocks',
          );

          const readableTarget = and(
            isNull(socialWorkoutPosts.deletedAt),
            postIsNotModerationRestricted(transaction, socialWorkoutPosts.id),
            profileIsNotModerationRestricted(
              transaction,
              socialWorkoutPosts.userId,
            ),
            notExists(
              transaction
                .select({ id: socialBlocks.id })
                .from(socialBlocks)
                .where(
                  and(
                    eq(socialBlocks.blockerUserId, ownerUserId),
                    eq(socialBlocks.blockedUserId, socialWorkoutPosts.userId),
                  ),
                ),
            ),
            notExists(
              transaction
                .select({ id: socialBlocks.id })
                .from(socialBlocks)
                .where(
                  and(
                    eq(socialBlocks.blockerUserId, socialWorkoutPosts.userId),
                    eq(socialBlocks.blockedUserId, ownerUserId),
                  ),
                ),
            ),
            or(
              eq(socialWorkoutPosts.userId, ownerUserId),
              eq(socialProfiles.visibility, 'public'),
              exists(
                transaction
                  .select({ id: socialFollows.id })
                  .from(socialFollows)
                  .where(
                    and(
                      eq(socialFollows.followerUserId, ownerUserId),
                      eq(
                        socialFollows.followedUserId,
                        socialWorkoutPosts.userId,
                      ),
                    ),
                  ),
              ),
            ),
          );

          const reactionRows = await transaction
            .select({ createdAt: socialWorkoutReactions.createdAt })
            .from(socialWorkoutReactions)
            .innerJoin(
              socialWorkoutPosts,
              eq(socialWorkoutReactions.postId, socialWorkoutPosts.id),
            )
            .innerJoin(
              socialProfiles,
              eq(socialWorkoutPosts.userId, socialProfiles.userId),
            )
            .where(
              and(
                eq(socialWorkoutReactions.userId, ownerUserId),
                readableTarget,
              ),
            )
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
              body: socialWorkoutComments.body,
              createdAt: socialWorkoutComments.createdAt,
            })
            .from(socialWorkoutComments)
            .innerJoin(
              socialWorkoutPosts,
              eq(socialWorkoutComments.postId, socialWorkoutPosts.id),
            )
            .innerJoin(
              socialProfiles,
              eq(socialWorkoutPosts.userId, socialProfiles.userId),
            )
            .where(
              and(
                eq(socialWorkoutComments.userId, ownerUserId),
                readableTarget,
              ),
            )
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

          return {
            profile: profileRow ?? null,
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
            authoredStories: storyRows.map((story) => ({
              caption: story.caption,
              overlay:
                story.overlayText && story.overlayPlacement
                  ? {
                      text: story.overlayText,
                      placement: story.overlayPlacement,
                    }
                  : null,
              audience: story.audience,
              createdAt: story.createdAt,
              expiresAt: story.expiresAt,
              archivedAt: story.archivedAt,
            })),
            storyViews: storyViewRows,
            authoredStoryLikes: storyLikeRows,
            authoredStoryReactions: storyReactionRows,
            storyCloseFriends: closeFriendRows,
            authoredStoryReplies: storyReplyRows,
            storyHighlights: highlightRows,
            storyHighlightItems: highlightItemRows,
            storyPushPreference: pushPreferenceRow ?? null,
            outgoingFollows: followRows,
            outgoingFollowRequests: followRequestRows,
            outgoingBlocks: blockRows,
            authoredReactions: reactionRows,
            authoredComments: commentRows,
          };
        }),
      'Failed to load complete Social export source',
    );
  }
}
