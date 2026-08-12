import type { Database } from '../../db/client.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import {
  decodeSocialStoryExpansionCursor,
  encodeSocialStoryExpansionCursor,
} from './social-story-expansion-cursor.js';

export const SOCIAL_STORY_CLOSE_FRIEND_SCHEMA_VERSION = 1 as const;
export const SOCIAL_STORY_VIEWER_SCHEMA_VERSION = 1 as const;

export type SocialStoryCloseFriendDto = {
  schemaVersion: typeof SOCIAL_STORY_CLOSE_FRIEND_SCHEMA_VERSION;
  profile: SocialProfileDto;
  addedAt: string;
};

export type SocialStoryViewerDto = {
  schemaVersion: typeof SOCIAL_STORY_VIEWER_SCHEMA_VERSION;
  profile: SocialProfileDto;
  viewedAt: string;
};

export type SocialStoryExpansionPage<T> = {
  schemaVersion: 1;
  items: T[];
  nextCursor: string | null;
};

export type SocialStoryAudienceServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_PROFILE_NOT_FOUND'
  | 'SOCIAL_STORY_CLOSE_FRIEND_INVALID'
  | 'SOCIAL_STORY_INVALID_CURSOR'
  | 'SOCIAL_STORY_NOT_FOUND';

export class SocialStoryAudienceServiceError extends Error {
  constructor(readonly code: SocialStoryAudienceServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryAudienceServiceError';
  }
}

const requireCursor = (value: string | undefined) => {
  const cursor = decodeSocialStoryExpansionCursor(value);
  if (cursor === null) {
    throw new SocialStoryAudienceServiceError('SOCIAL_STORY_INVALID_CURSOR');
  }
  return cursor;
};

export const createSocialStoryAudienceService = (db: Database) => {
  const repositories = createRepositoryLayer(db);

  return {
    async addCloseFriend(ownerUserId: string, username: string) {
      const owner = await repositories.socialProfiles.getByUserId(ownerUserId);
      if (!owner) {
        throw new SocialStoryAudienceServiceError('SOCIAL_PROFILE_REQUIRED');
      }
      const member = await repositories.socialProfiles.getByUsername(username);
      if (!member) {
        throw new SocialStoryAudienceServiceError('SOCIAL_PROFILE_NOT_FOUND');
      }
      if (
        member.userId === ownerUserId ||
        !(await repositories.socialStoryExpansion.canAddCloseFriend(
          ownerUserId,
          member.userId,
        ))
      ) {
        throw new SocialStoryAudienceServiceError(
          'SOCIAL_STORY_CLOSE_FRIEND_INVALID',
        );
      }
      const membership = await repositories.socialStoryExpansion.addCloseFriend(
        ownerUserId,
        member.userId,
        new Date(),
      );
      return {
        schemaVersion: SOCIAL_STORY_CLOSE_FRIEND_SCHEMA_VERSION,
        profile: toSocialProfileDto(member),
        addedAt: membership.createdAt.toISOString(),
      } satisfies SocialStoryCloseFriendDto;
    },

    async removeCloseFriend(
      ownerUserId: string,
      username: string,
    ): Promise<void> {
      const member = await repositories.socialProfiles.getByUsername(username);
      if (!member) return;
      await repositories.socialStoryExpansion.removeCloseFriend(
        ownerUserId,
        member.userId,
      );
    },

    async listCloseFriends(
      ownerUserId: string,
      input: { limit: number; cursor?: string },
    ): Promise<SocialStoryExpansionPage<SocialStoryCloseFriendDto>> {
      const rows = await repositories.socialStoryExpansion.listCloseFriends(
        ownerUserId,
        input.limit + 1,
        requireCursor(input.cursor),
      );
      const pageRows = rows.slice(0, input.limit);
      return {
        schemaVersion: 1,
        items: pageRows.map((row) => ({
          schemaVersion: SOCIAL_STORY_CLOSE_FRIEND_SCHEMA_VERSION,
          profile: toSocialProfileDto(row.profile),
          addedAt: row.membership.createdAt.toISOString(),
        })),
        nextCursor:
          rows.length > input.limit && pageRows.length > 0
            ? encodeSocialStoryExpansionCursor({
                createdAt: pageRows[pageRows.length - 1]!.membership.createdAt,
                id: pageRows[pageRows.length - 1]!.membership.memberUserId,
              })
            : null,
      };
    },

    async listViewers(
      ownerUserId: string,
      storyId: string,
      input: { limit: number; cursor?: string },
    ): Promise<SocialStoryExpansionPage<SocialStoryViewerDto>> {
      const rows = await repositories.socialStoryExpansion.listViewersOwned(
        ownerUserId,
        storyId,
        input.limit + 1,
        requireCursor(input.cursor),
      );
      if (!rows) {
        throw new SocialStoryAudienceServiceError('SOCIAL_STORY_NOT_FOUND');
      }
      const pageRows = rows.slice(0, input.limit);
      return {
        schemaVersion: 1,
        items: pageRows.map((row) => ({
          schemaVersion: SOCIAL_STORY_VIEWER_SCHEMA_VERSION,
          profile: toSocialProfileDto(row.profile),
          viewedAt: row.view.viewedAt.toISOString(),
        })),
        nextCursor:
          rows.length > input.limit && pageRows.length > 0
            ? encodeSocialStoryExpansionCursor({
                createdAt: pageRows[pageRows.length - 1]!.view.viewedAt,
                id: pageRows[pageRows.length - 1]!.view.viewerUserId,
              })
            : null,
      };
    },
  };
};
