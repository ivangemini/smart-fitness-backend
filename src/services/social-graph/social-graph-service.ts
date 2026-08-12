import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
  type SocialGraphListCursor,
  type SocialGraphListRow,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import {
  createFollowAcceptedNotification,
  createFollowRequestNotification,
  removeFollowAcceptedNotification,
  removeFollowRequestNotification,
} from '../social-notification/index.js';
import { toSocialProfileDto } from '../social-profile/social-profile-service.js';
import {
  assertSocialProfileViewIsNotBlocked,
  assertSocialRelationshipIsNotBlocked,
  assertSocialTargetIsNotSelf,
  SOCIAL_PROFILE_LIST_DTO_SCHEMA_VERSION,
  SocialGraphServiceError,
  toSocialProfileListItemDto,
  toSocialRelationshipDto,
  type SocialProfileListPageDto,
  type SocialProfileViewDto,
  type SocialRelationshipDto,
} from './social-graph-model.js';

export type SocialGraphListInput = {
  limit: number;
  cursor?: string | undefined;
};

export type SocialGraphService = {
  getProfileView(
    viewerUserId: string,
    username: string,
  ): Promise<SocialProfileViewDto>;
  listFollowers(
    viewerUserId: string,
    input: SocialGraphListInput,
  ): Promise<SocialProfileListPageDto>;
  listFollowing(
    viewerUserId: string,
    input: SocialGraphListInput,
  ): Promise<SocialProfileListPageDto>;
  listIncomingFollowRequests(
    viewerUserId: string,
    input: SocialGraphListInput,
  ): Promise<SocialProfileListPageDto>;
  listOutgoingFollowRequests(
    viewerUserId: string,
    input: SocialGraphListInput,
  ): Promise<SocialProfileListPageDto>;
  follow(
    viewerUserId: string,
    username: string,
  ): Promise<SocialRelationshipDto>;
  unfollow(
    viewerUserId: string,
    username: string,
  ): Promise<SocialRelationshipDto>;
  approveFollowRequest(
    viewerUserId: string,
    requesterUsername: string,
  ): Promise<SocialRelationshipDto>;
  rejectFollowRequest(
    viewerUserId: string,
    requesterUsername: string,
  ): Promise<SocialRelationshipDto>;
  block(viewerUserId: string, username: string): Promise<SocialRelationshipDto>;
  unblock(
    viewerUserId: string,
    username: string,
  ): Promise<SocialRelationshipDto>;
};

const loadTargetProfile = async (
  repositories: RepositoryLayer,
  username: string,
): Promise<SocialProfileRow> => {
  const profile = await repositories.socialProfiles.getByUsername(username);
  if (!profile) {
    throw new SocialGraphServiceError('SOCIAL_PROFILE_NOT_FOUND');
  }
  return profile;
};

const requireOwnProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<void> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialGraphServiceError('SOCIAL_PROFILE_REQUIRED');
  }
};

const encodeListCursor = (row: SocialGraphListRow): string =>
  Buffer.from(
    JSON.stringify({
      createdAt: row.edgeCreatedAt.toISOString(),
      id: row.edgeId,
    }),
    'utf8',
  ).toString('base64url');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const decodeListCursor = (
  value: string | undefined,
): SocialGraphListCursor | undefined => {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as { createdAt?: unknown; id?: unknown };
    if (
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      !UUID_PATTERN.test(parsed.id)
    ) {
      throw new Error('invalid cursor');
    }
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error('invalid cursor');
    return { createdAt, id: parsed.id };
  } catch {
    throw new SocialGraphServiceError('SOCIAL_RELATION_LIST_INVALID_CURSOR');
  }
};

const loadListPage = async (
  input: SocialGraphListInput,
  load: (
    limit: number,
    cursor?: SocialGraphListCursor,
  ) => Promise<SocialGraphListRow[]>,
): Promise<SocialProfileListPageDto> => {
  const rows = await load(input.limit + 1, decodeListCursor(input.cursor));
  const hasMore = rows.length > input.limit;
  const pageRows = rows.slice(0, input.limit);
  return {
    schemaVersion: SOCIAL_PROFILE_LIST_DTO_SCHEMA_VERSION,
    items: pageRows.map(toSocialProfileListItemDto),
    nextCursor:
      hasMore && pageRows.length > 0
        ? encodeListCursor(pageRows[pageRows.length - 1]!)
        : null,
  };
};

export const createSocialGraphService = (db: Database): SocialGraphService => {
  const repositories = createRepositoryLayer(db);

  return {
    async getProfileView(viewerUserId, username) {
      const profile = await loadTargetProfile(repositories, username);
      const relationship = await repositories.socialGraph.getRelationship(
        viewerUserId,
        profile.userId,
      );
      assertSocialProfileViewIsNotBlocked(relationship);
      if (
        profile.visibility === 'private' &&
        profile.userId !== viewerUserId &&
        !relationship.following &&
        !relationship.incomingRequest
      ) {
        throw new SocialGraphServiceError('SOCIAL_PROFILE_PRIVATE');
      }
      return {
        profile: toSocialProfileDto(profile),
        relationship: toSocialRelationshipDto(relationship),
      };
    },

    listFollowers(viewerUserId, input) {
      return loadListPage(input, (limit, cursor) =>
        repositories.socialGraph.listFollowers(viewerUserId, limit, cursor),
      );
    },

    listFollowing(viewerUserId, input) {
      return loadListPage(input, (limit, cursor) =>
        repositories.socialGraph.listFollowing(viewerUserId, limit, cursor),
      );
    },

    listIncomingFollowRequests(viewerUserId, input) {
      return loadListPage(input, (limit, cursor) =>
        repositories.socialGraph.listIncomingFollowRequests(
          viewerUserId,
          limit,
          cursor,
        ),
      );
    },

    listOutgoingFollowRequests(viewerUserId, input) {
      return loadListPage(input, (limit, cursor) =>
        repositories.socialGraph.listOutgoingFollowRequests(
          viewerUserId,
          limit,
          cursor,
        ),
      );
    },

    follow(viewerUserId, username) {
      return repositories.runInTransaction(async (tx) => {
        await requireOwnProfile(tx, viewerUserId);
        const profile = await loadTargetProfile(tx, username);
        assertSocialTargetIsNotSelf(viewerUserId, profile.userId);
        const relationship = await tx.socialGraph.getRelationship(
          viewerUserId,
          profile.userId,
        );
        assertSocialRelationshipIsNotBlocked(relationship);

        if (profile.visibility === 'public') {
          await tx.socialGraph.deleteFollowRequest(
            viewerUserId,
            profile.userId,
          );
          await removeFollowRequestNotification(
            tx,
            viewerUserId,
            profile.userId,
          );
          await tx.socialGraph.createFollow(viewerUserId, profile.userId);
        } else if (!relationship.following) {
          await tx.socialGraph.createFollowRequest(
            viewerUserId,
            profile.userId,
          );
          await createFollowRequestNotification(
            tx,
            viewerUserId,
            profile.userId,
          );
        }

        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, profile.userId),
        );
      });
    },

    unfollow(viewerUserId, username) {
      return repositories.runInTransaction(async (tx) => {
        const profile = await loadTargetProfile(tx, username);
        assertSocialTargetIsNotSelf(viewerUserId, profile.userId);
        await tx.socialGraph.deleteFollow(viewerUserId, profile.userId);
        await tx.socialGraph.deleteFollowRequest(viewerUserId, profile.userId);
        await tx.socialStoryExpansion.removeCloseFriend(
          profile.userId,
          viewerUserId,
        );
        await removeFollowRequestNotification(tx, viewerUserId, profile.userId);
        await removeFollowAcceptedNotification(
          tx,
          profile.userId,
          viewerUserId,
        );
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, profile.userId),
        );
      });
    },

    approveFollowRequest(viewerUserId, requesterUsername) {
      return repositories.runInTransaction(async (tx) => {
        await requireOwnProfile(tx, viewerUserId);
        const requester = await loadTargetProfile(tx, requesterUsername);
        assertSocialTargetIsNotSelf(viewerUserId, requester.userId);
        const relationship = await tx.socialGraph.getRelationship(
          viewerUserId,
          requester.userId,
        );
        assertSocialRelationshipIsNotBlocked(relationship);

        const deleted = await tx.socialGraph.deleteFollowRequest(
          requester.userId,
          viewerUserId,
        );
        if (deleted === 0 && !relationship.followedBy) {
          throw new SocialGraphServiceError('SOCIAL_FOLLOW_REQUEST_NOT_FOUND');
        }
        await removeFollowRequestNotification(
          tx,
          requester.userId,
          viewerUserId,
        );
        await tx.socialGraph.createFollow(requester.userId, viewerUserId);
        await createFollowAcceptedNotification(
          tx,
          viewerUserId,
          requester.userId,
        );
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, requester.userId),
        );
      });
    },

    rejectFollowRequest(viewerUserId, requesterUsername) {
      return repositories.runInTransaction(async (tx) => {
        const requester = await loadTargetProfile(tx, requesterUsername);
        assertSocialTargetIsNotSelf(viewerUserId, requester.userId);
        await tx.socialGraph.deleteFollowRequest(
          requester.userId,
          viewerUserId,
        );
        await removeFollowRequestNotification(
          tx,
          requester.userId,
          viewerUserId,
        );
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, requester.userId),
        );
      });
    },

    block(viewerUserId, username) {
      return repositories.runInTransaction(async (tx) => {
        const profile = await loadTargetProfile(tx, username);
        assertSocialTargetIsNotSelf(viewerUserId, profile.userId);
        await tx.socialGraph.createBlock(viewerUserId, profile.userId);
        await tx.socialGraph.clearConnectionsBetween(
          viewerUserId,
          profile.userId,
        );
        await tx.socialStoryExpansion.clearCloseFriendMembershipBetween(
          viewerUserId,
          profile.userId,
        );
        await tx.socialStoryLikes.clearBetweenUsers(
          viewerUserId,
          profile.userId,
        );
        await tx.socialStoryReactions.clearBetweenUsers(
          viewerUserId,
          profile.userId,
        );
        await tx.socialWorkoutReactions.clearBetweenUsers(
          viewerUserId,
          profile.userId,
        );
        await tx.socialWorkoutComments.clearBetweenUsers(
          viewerUserId,
          profile.userId,
        );
        await tx.socialNotifications.clearBetweenUsers(
          viewerUserId,
          profile.userId,
        );
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, profile.userId),
        );
      });
    },

    unblock(viewerUserId, username) {
      return repositories.runInTransaction(async (tx) => {
        const profile = await loadTargetProfile(tx, username);
        assertSocialTargetIsNotSelf(viewerUserId, profile.userId);
        await tx.socialGraph.deleteBlock(viewerUserId, profile.userId);
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, profile.userId),
        );
      });
    },
  };
};
