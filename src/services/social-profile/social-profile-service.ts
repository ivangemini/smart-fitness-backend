import type { Database } from '../../db/client.js';
import {
  ConflictRepositoryError,
  NotFoundRepositoryError,
} from '../../lib/repository-errors.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  normalizeSocialUsername,
  type CreateSocialProfileInput,
  type UpdateSocialProfileInput,
} from '../../repositories/social-profile-repository.js';
import type {
  SocialProfileRow,
  SocialProfileVisibility,
} from '../../schema/social-profiles.js';

export const SOCIAL_PROFILE_DTO_SCHEMA_VERSION = 1 as const;

export type SocialProfileDto = {
  schemaVersion: typeof SOCIAL_PROFILE_DTO_SCHEMA_VERSION;
  username: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  visibility: SocialProfileVisibility;
  createdAt: string;
  updatedAt: string;
};

export type UpsertOwnSocialProfileInput = {
  username: string;
  displayName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  visibility?: SocialProfileVisibility;
};

export type SocialProfileServiceErrorCode =
  | 'SOCIAL_PROFILE_NOT_FOUND'
  | 'SOCIAL_PROFILE_PRIVATE'
  | 'SOCIAL_USERNAME_TAKEN';

export class SocialProfileServiceError extends Error {
  constructor(readonly code: SocialProfileServiceErrorCode) {
    super(code);
    this.name = 'SocialProfileServiceError';
  }
}

export type SocialProfileService = {
  getOwnProfile(userId: string): Promise<SocialProfileDto | null>;
  getProfileByUsername(
    viewerUserId: string,
    username: string,
  ): Promise<SocialProfileDto>;
  upsertOwnProfile(
    userId: string,
    input: UpsertOwnSocialProfileInput,
  ): Promise<SocialProfileDto>;
};

export const toSocialProfileDto = (
  profile: SocialProfileRow,
): SocialProfileDto => ({
  schemaVersion: SOCIAL_PROFILE_DTO_SCHEMA_VERSION,
  username: profile.username,
  displayName: profile.displayName,
  bio: profile.bio ?? null,
  avatarUrl: profile.avatarUrl ?? null,
  visibility: profile.visibility,
  createdAt: profile.createdAt.toISOString(),
  updatedAt: profile.updatedAt.toISOString(),
});

export const createSocialProfileService = (
  db: Database,
): SocialProfileService => {
  const repositories = createRepositoryLayer(db);

  return {
    async getOwnProfile(userId) {
      const profile = await repositories.socialProfiles.getByUserId(userId);
      return profile ? toSocialProfileDto(profile) : null;
    },

    async getProfileByUsername(viewerUserId, username) {
      const profile = await repositories.socialProfiles.getByUsername(username);
      if (!profile) {
        throw new SocialProfileServiceError('SOCIAL_PROFILE_NOT_FOUND');
      }
      if (profile.visibility === 'private' && profile.userId !== viewerUserId) {
        throw new SocialProfileServiceError('SOCIAL_PROFILE_PRIVATE');
      }
      return toSocialProfileDto(profile);
    },

    async upsertOwnProfile(userId, input) {
      const username = normalizeSocialUsername(input.username);
      const usernameOwner =
        await repositories.socialProfiles.getByUsernameIncludingRestricted(
          username,
        );
      if (usernameOwner && usernameOwner.userId !== userId) {
        throw new SocialProfileServiceError('SOCIAL_USERNAME_TAKEN');
      }

      const existing =
        await repositories.socialProfiles.getByUserIdIncludingRestricted(userId);
      try {
        if (existing) {
          const visible = await repositories.socialProfiles.getByUserId(userId);
          if (!visible) {
            throw new SocialProfileServiceError('SOCIAL_PROFILE_NOT_FOUND');
          }
          const update: UpdateSocialProfileInput = { username };
          if (input.displayName !== undefined) {
            update.displayName = input.displayName;
          }
          if (input.bio !== undefined) update.bio = input.bio;
          if (input.avatarUrl !== undefined) update.avatarUrl = input.avatarUrl;
          if (input.visibility !== undefined) {
            update.visibility = input.visibility;
          }
          return toSocialProfileDto(
            await repositories.socialProfiles.updateByUserId(userId, update),
          );
        }

        const user = await repositories.users.getById(userId);
        if (!user) {
          throw new NotFoundRepositoryError('User not found', { userId });
        }
        const create: CreateSocialProfileInput = {
          userId,
          username,
          displayName: input.displayName?.trim() || user.displayName || username,
          bio: input.bio ?? null,
          avatarUrl: input.avatarUrl ?? user.avatarUrl ?? null,
          visibility: input.visibility ?? 'public',
        };
        return toSocialProfileDto(
          await repositories.socialProfiles.create(create),
        );
      } catch (error) {
        if (error instanceof ConflictRepositoryError) {
          const concurrent =
            await repositories.socialProfiles.getByUserIdIncludingRestricted(
              userId,
            );
          if (concurrent?.username === username) {
            const visible = await repositories.socialProfiles.getByUserId(userId);
            if (!visible) {
              throw new SocialProfileServiceError('SOCIAL_PROFILE_NOT_FOUND');
            }
            return toSocialProfileDto(concurrent);
          }
          throw new SocialProfileServiceError('SOCIAL_USERNAME_TAKEN');
        }
        throw error;
      }
    },
  };
};
