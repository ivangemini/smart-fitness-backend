import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import { toSocialProfileDto } from '../social-profile/social-profile-service.js';
import {
  assertSocialProfileViewIsNotBlocked,
  assertSocialRelationshipIsNotBlocked,
  assertSocialTargetIsNotSelf,
  SocialGraphServiceError,
  toSocialRelationshipDto,
  type SocialProfileViewDto,
  type SocialRelationshipDto,
} from './social-graph-model.js';

export type SocialGraphService = {
  getProfileView(
    viewerUserId: string,
    username: string,
  ): Promise<SocialProfileViewDto>;
  follow(viewerUserId: string, username: string): Promise<SocialRelationshipDto>;
  unfollow(viewerUserId: string, username: string): Promise<SocialRelationshipDto>;
  approveFollowRequest(
    viewerUserId: string,
    requesterUsername: string,
  ): Promise<SocialRelationshipDto>;
  rejectFollowRequest(
    viewerUserId: string,
    requesterUsername: string,
  ): Promise<SocialRelationshipDto>;
  block(viewerUserId: string, username: string): Promise<SocialRelationshipDto>;
  unblock(viewerUserId: string, username: string): Promise<SocialRelationshipDto>;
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

    follow(viewerUserId, username) {
      return repositories.runInTransaction(async (tx) => {
        const profile = await loadTargetProfile(tx, username);
        assertSocialTargetIsNotSelf(viewerUserId, profile.userId);
        const relationship = await tx.socialGraph.getRelationship(
          viewerUserId,
          profile.userId,
        );
        assertSocialRelationshipIsNotBlocked(relationship);

        if (profile.visibility === 'public') {
          await tx.socialGraph.deleteFollowRequest(viewerUserId, profile.userId);
          await tx.socialGraph.createFollow(viewerUserId, profile.userId);
        } else if (!relationship.following) {
          await tx.socialGraph.createFollowRequest(viewerUserId, profile.userId);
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
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, profile.userId),
        );
      });
    },

    approveFollowRequest(viewerUserId, requesterUsername) {
      return repositories.runInTransaction(async (tx) => {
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
        await tx.socialGraph.createFollow(requester.userId, viewerUserId);
        return toSocialRelationshipDto(
          await tx.socialGraph.getRelationship(viewerUserId, requester.userId),
        );
      });
    },

    rejectFollowRequest(viewerUserId, requesterUsername) {
      return repositories.runInTransaction(async (tx) => {
        const requester = await loadTargetProfile(tx, requesterUsername);
        assertSocialTargetIsNotSelf(viewerUserId, requester.userId);
        await tx.socialGraph.deleteFollowRequest(requester.userId, viewerUserId);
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
