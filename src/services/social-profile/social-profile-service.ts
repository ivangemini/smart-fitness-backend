import { createHash } from 'node:crypto';

import type { Database } from '../../db/client.js';
import {
  assertModerationAllowed,
  assertModerationHash,
  ContentModerationOrchestrator,
  type ContentModerationOrchestratorOptions,
  type TextModerationSurface,
} from '../../modules/content-moderation/index.js';
import type { SocialMediaOwnerAssetDto } from '../../modules/social-media/upload-contracts.js';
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
import { toSocialMediaOwnerAssetDto } from '../social-media-upload/index.js';

export const SOCIAL_PROFILE_DTO_SCHEMA_VERSION = 1 as const;
export const SOCIAL_PROFILE_MANAGED_AVATAR_SCHEMA_VERSION = 1 as const;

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
  visibility?: SocialProfileVisibility;
};

export type BindOwnManagedAvatarInput = {
  schemaVersion: typeof SOCIAL_PROFILE_MANAGED_AVATAR_SCHEMA_VERSION;
  assetId: string;
  expectedStateVersion: number;
};

export type BindOwnManagedAvatarResult = {
  profile: SocialProfileDto;
  asset: SocialMediaOwnerAssetDto;
};

export type SocialProfileServiceErrorCode =
  | 'SOCIAL_PROFILE_NOT_FOUND'
  | 'SOCIAL_PROFILE_PRIVATE'
  | 'SOCIAL_USERNAME_TAKEN'
  | 'SOCIAL_MEDIA_AVATAR_NOT_FOUND'
  | 'SOCIAL_MEDIA_AVATAR_INVALID_TYPE'
  | 'SOCIAL_MEDIA_AVATAR_NOT_APPROVED'
  | 'SOCIAL_MEDIA_AVATAR_STALE_STATE';

export class SocialProfileServiceError extends Error {
  constructor(readonly code: SocialProfileServiceErrorCode) {
    super(code);
    this.name = 'SocialProfileServiceError';
  }
}

export type SocialProfileService = {
  getOwnProfile(userId: string): Promise<SocialProfileDto | null>;
  getOwnManagedAvatar(userId: string): Promise<SocialMediaOwnerAssetDto | null>;
  getProfileByUsername(
    viewerUserId: string,
    username: string,
  ): Promise<SocialProfileDto>;
  upsertOwnProfile(
    userId: string,
    input: UpsertOwnSocialProfileInput,
  ): Promise<SocialProfileDto>;
  bindOwnManagedAvatar(
    userId: string,
    input: BindOwnManagedAvatarInput,
  ): Promise<BindOwnManagedAvatarResult>;
};

export type SocialProfileServiceOptions = {
  contentModeration?: ContentModerationOrchestratorOptions;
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

const profileSubmissionKey = (
  surface: TextModerationSurface,
  text: string,
): string =>
  `profile:${createHash('sha256')
    .update(`${surface}\u0000${text}`, 'utf8')
    .digest('hex')}`;

const moderateProfileField = async (
  moderation: ContentModerationOrchestrator | undefined,
  userId: string,
  surface: TextModerationSurface,
  text: string,
): Promise<string> => {
  if (!moderation) return text.trim();
  const moderated = await moderation.moderateText({
    userId,
    surface,
    submissionKey: profileSubmissionKey(surface, text),
    text,
  });
  assertModerationAllowed(moderated.outcome);
  assertModerationHash(
    surface,
    moderated.normalizedText,
    moderated.outcome.contentHash,
  );
  return moderated.normalizedText;
};

export const createSocialProfileService = (
  db: Database,
  options: SocialProfileServiceOptions = {},
): SocialProfileService => {
  const repositories = createRepositoryLayer(db);
  const moderation = options.contentModeration
    ? new ContentModerationOrchestrator(db, options.contentModeration)
    : undefined;

  return {
    async getOwnProfile(userId) {
      const profile = await repositories.socialProfiles.getByUserId(userId);
      return profile ? toSocialProfileDto(profile) : null;
    },

    async getOwnManagedAvatar(userId) {
      const profile = await repositories.socialProfiles.getByUserId(userId);
      if (!profile?.avatarMediaAssetId) return null;
      const asset = await repositories.socialMediaAssets.getOwnedById(
        userId,
        profile.avatarMediaAssetId,
      );
      return asset ? toSocialMediaOwnerAssetDto(asset) : null;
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
      let username = normalizeSocialUsername(input.username);
      const usernameOwner =
        await repositories.socialProfiles.getByUsernameIncludingRestricted(
          username,
        );
      if (usernameOwner && usernameOwner.userId !== userId) {
        throw new SocialProfileServiceError('SOCIAL_USERNAME_TAKEN');
      }

      const existing =
        await repositories.socialProfiles.getByUserIdIncludingRestricted(
          userId,
        );
      if (existing) {
        const visible = await repositories.socialProfiles.getByUserId(userId);
        if (!visible) {
          throw new SocialProfileServiceError('SOCIAL_PROFILE_NOT_FOUND');
        }
      }

      let userDisplayName: string | null = null;
      if (!existing) {
        const user = await repositories.users.getById(userId);
        if (!user) {
          throw new NotFoundRepositoryError('User not found', { userId });
        }
        userDisplayName = user.displayName;
      }

      username = await moderateProfileField(
        moderation,
        userId,
        'profile_username',
        username,
      );
      const proposedDisplayName = existing
        ? input.displayName
        : input.displayName?.trim() || userDisplayName || username;
      const displayName =
        proposedDisplayName === undefined
          ? undefined
          : await moderateProfileField(
              moderation,
              userId,
              'profile_display_name',
              proposedDisplayName,
            );
      const proposedBio = input.bio;
      const bio =
        proposedBio === undefined || proposedBio === null || !proposedBio.trim()
          ? proposedBio
          : await moderateProfileField(
              moderation,
              userId,
              'profile_bio',
              proposedBio,
            );

      try {
        if (existing) {
          const update: UpdateSocialProfileInput = { username };
          if (displayName !== undefined) update.displayName = displayName;
          if (bio !== undefined) update.bio = bio;
          if (input.visibility !== undefined) {
            update.visibility = input.visibility;
          }
          return toSocialProfileDto(
            await repositories.socialProfiles.updateByUserId(userId, update),
          );
        }

        const create: CreateSocialProfileInput = {
          userId,
          username,
          displayName: displayName ?? username,
          bio: bio ?? null,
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
            const visible =
              await repositories.socialProfiles.getByUserId(userId);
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

    async bindOwnManagedAvatar(userId, input) {
      const now = new Date();
      return repositories.runInTransaction(async (transaction) => {
        const profile = await transaction.socialProfiles.getByUserId(userId);
        if (!profile) {
          throw new SocialProfileServiceError('SOCIAL_PROFILE_NOT_FOUND');
        }
        const asset = await transaction.socialMediaAssets.getOwnedById(
          userId,
          input.assetId,
        );
        if (!asset) {
          throw new SocialProfileServiceError('SOCIAL_MEDIA_AVATAR_NOT_FOUND');
        }
        if (asset.assetType !== 'avatar') {
          throw new SocialProfileServiceError(
            'SOCIAL_MEDIA_AVATAR_INVALID_TYPE',
          );
        }
        if (asset.stateVersion !== input.expectedStateVersion) {
          throw new SocialProfileServiceError(
            'SOCIAL_MEDIA_AVATAR_STALE_STATE',
          );
        }
        const avatarUrl = asset.publicDescriptor?.variants.avatar_256?.url;
        if (asset.state !== 'approved' || !avatarUrl) {
          throw new SocialProfileServiceError(
            'SOCIAL_MEDIA_AVATAR_NOT_APPROVED',
          );
        }

        const updated =
          await transaction.socialProfiles.bindApprovedManagedAvatar({
            userId,
            assetId: asset.id,
            expectedStateVersion: asset.stateVersion,
            avatarUrl,
            now,
          });
        if (!updated) {
          throw new SocialProfileServiceError(
            'SOCIAL_MEDIA_AVATAR_STALE_STATE',
          );
        }

        if (
          profile.avatarMediaAssetId &&
          profile.avatarMediaAssetId !== asset.id
        ) {
          const previous = await transaction.socialMediaAssets.getOwnedById(
            userId,
            profile.avatarMediaAssetId,
          );
          if (previous && previous.state !== 'deleted') {
            const deleted = await transaction.socialMediaAssets.transitionOwned(
              {
                assetId: previous.id,
                userId,
                expectedState: previous.state,
                expectedStateVersion: previous.stateVersion,
                expectedProcessingToken:
                  previous.state === 'processing'
                    ? previous.processingToken
                    : null,
                nextState: 'deleted',
                nextStateReasonCode: 'user_deleted',
                nextProcessingToken: null,
                nextProcessingLeaseExpiresAt: null,
                nextPublicDescriptor: null,
                nextRetentionUntil: now,
                transitionAt: now,
                timestampField: 'deletedAt',
              },
            );
            if (!deleted) {
              throw new SocialProfileServiceError(
                'SOCIAL_MEDIA_AVATAR_STALE_STATE',
              );
            }
          }
        }

        return {
          profile: toSocialProfileDto(updated),
          asset: toSocialMediaOwnerAssetDto(asset),
        };
      });
    },
  };
};
