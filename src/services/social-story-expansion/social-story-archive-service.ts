import type { Database } from '../../db/client.js';
import {
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
} from '../../modules/social-media/contracts.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import type { SocialStoryArchiveListRow } from '../../repositories/social-story-archive-repository.js';
import { SocialStoryPushDeliveryRepository } from '../../repositories/social-story-push-delivery-repository.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import {
  decodeSocialStoryExpansionCursor,
  encodeSocialStoryExpansionCursor,
} from './social-story-expansion-cursor.js';
import type { SocialStoryExpansionPage } from './social-story-audience-service.js';

export const SOCIAL_STORY_ARCHIVE_SCHEMA_VERSION = 1 as const;
export const SOCIAL_STORY_HIGHLIGHT_SCHEMA_VERSION = 1 as const;
export const SOCIAL_STORY_PUSH_PREFERENCE_SCHEMA_VERSION = 1 as const;

export type SocialStoryArchiveItemDto = {
  schemaVersion: typeof SOCIAL_STORY_ARCHIVE_SCHEMA_VERSION;
  id: string;
  author: SocialProfileDto;
  image: SocialMediaPublicDescriptor;
  caption: string | null;
  overlay: { text: string; placement: 'top' | 'center' | 'bottom' } | null;
  audience: 'following' | 'close_friends';
  createdAt: string;
  expiresAt: string;
  archivedAt: string;
};

export type SocialStoryHighlightDto = {
  schemaVersion: typeof SOCIAL_STORY_HIGHLIGHT_SCHEMA_VERSION;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type SocialStoryHighlightItemsDto = {
  schemaVersion: typeof SOCIAL_STORY_HIGHLIGHT_SCHEMA_VERSION;
  highlight: SocialStoryHighlightDto;
  items: Array<{ position: number; story: SocialStoryArchiveItemDto }>;
};

export type SocialStoryPushPreferenceDto = {
  schemaVersion: typeof SOCIAL_STORY_PUSH_PREFERENCE_SCHEMA_VERSION;
  requestedEnabled: boolean;
  deliveryProviderAvailable: boolean;
  effectiveEnabled: boolean;
  updatedAt: string | null;
};

export type SocialStoryArchiveServiceErrorCode =
  | 'SOCIAL_STORY_INVALID_CURSOR'
  | 'SOCIAL_STORY_ARCHIVE_INVALID_MEDIA'
  | 'SOCIAL_STORY_HIGHLIGHT_NOT_FOUND'
  | 'SOCIAL_STORY_HIGHLIGHT_ITEM_INVALID';

export class SocialStoryArchiveServiceError extends Error {
  constructor(readonly code: SocialStoryArchiveServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryArchiveServiceError';
  }
}

const requireCursor = (value: string | undefined) => {
  const cursor = decodeSocialStoryExpansionCursor(value);
  if (cursor === null) {
    throw new SocialStoryArchiveServiceError('SOCIAL_STORY_INVALID_CURSOR');
  }
  return cursor;
};

const toArchiveItemDto = (
  row: SocialStoryArchiveListRow,
): SocialStoryArchiveItemDto => {
  const image = socialMediaPublicDescriptorSchema.safeParse(row.image);
  if (
    !image.success ||
    image.data.assetType !== 'story_image' ||
    image.data.assetId !== row.story.mediaAssetId ||
    row.story.archivedAt === null
  ) {
    throw new SocialStoryArchiveServiceError(
      'SOCIAL_STORY_ARCHIVE_INVALID_MEDIA',
    );
  }
  return {
    schemaVersion: SOCIAL_STORY_ARCHIVE_SCHEMA_VERSION,
    id: row.story.id,
    author: toSocialProfileDto(row.author),
    image: image.data,
    caption: row.story.caption,
    overlay:
      row.story.overlayText && row.story.overlayPlacement
        ? {
            text: row.story.overlayText,
            placement: row.story.overlayPlacement,
          }
        : null,
    audience: row.story.audience,
    createdAt: row.story.createdAt.toISOString(),
    expiresAt: row.story.expiresAt.toISOString(),
    archivedAt: row.story.archivedAt.toISOString(),
  };
};

const toHighlightDto = (row: {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}): SocialStoryHighlightDto => ({
  schemaVersion: SOCIAL_STORY_HIGHLIGHT_SCHEMA_VERSION,
  id: row.id,
  title: row.title,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export const createSocialStoryArchiveService = (
  db: Database,
  options: {
    now?: () => Date;
    deliveryProviderAvailable?: boolean;
  } = {},
) => {
  const repositories = createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const deliveryProviderAvailable = options.deliveryProviderAvailable === true;

  return {
    async listArchive(
      userId: string,
      input: { limit: number; cursor?: string },
    ): Promise<SocialStoryExpansionPage<SocialStoryArchiveItemDto>> {
      const rows = await repositories.socialStoryArchive.listArchiveOwned(
        userId,
        input.limit + 1,
        requireCursor(input.cursor),
      );
      const pageRows = rows.slice(0, input.limit);
      return {
        schemaVersion: 1,
        items: pageRows.map(toArchiveItemDto),
        nextCursor:
          rows.length > input.limit && pageRows.length > 0
            ? encodeSocialStoryExpansionCursor({
                createdAt: pageRows[pageRows.length - 1]!.story.archivedAt!,
                id: pageRows[pageRows.length - 1]!.story.id,
              })
            : null,
      };
    },

    async createHighlight(userId: string, title: string) {
      const row = await repositories.socialStoryArchive.createHighlight(
        userId,
        title.trim(),
        now(),
      );
      return toHighlightDto(row);
    },

    async listHighlights(userId: string): Promise<SocialStoryHighlightDto[]> {
      const rows =
        await repositories.socialStoryArchive.listHighlightsOwned(userId);
      return rows.map(toHighlightDto);
    },

    async getHighlightItems(
      userId: string,
      highlightId: string,
    ): Promise<SocialStoryHighlightItemsDto> {
      const highlights =
        await repositories.socialStoryArchive.listHighlightsOwned(userId);
      const highlight = highlights.find((item) => item.id === highlightId);
      if (!highlight) {
        throw new SocialStoryArchiveServiceError(
          'SOCIAL_STORY_HIGHLIGHT_NOT_FOUND',
        );
      }
      const rows =
        await repositories.socialStoryArchive.listHighlightItemsOwned(
          userId,
          highlightId,
        );
      if (!rows) {
        throw new SocialStoryArchiveServiceError(
          'SOCIAL_STORY_HIGHLIGHT_NOT_FOUND',
        );
      }
      return {
        schemaVersion: SOCIAL_STORY_HIGHLIGHT_SCHEMA_VERSION,
        highlight: toHighlightDto(highlight),
        items: rows.map((row) => ({
          position: row.position,
          story: toArchiveItemDto(row),
        })),
      };
    },

    async deleteHighlight(userId: string, highlightId: string): Promise<void> {
      const deleted =
        await repositories.socialStoryArchive.deleteHighlightOwned(
          userId,
          highlightId,
        );
      if (!deleted) {
        throw new SocialStoryArchiveServiceError(
          'SOCIAL_STORY_HIGHLIGHT_NOT_FOUND',
        );
      }
    },

    async addHighlightItem(
      userId: string,
      highlightId: string,
      storyId: string,
      position: number,
    ): Promise<void> {
      const added =
        await repositories.socialStoryArchive.addArchivedStoryToHighlight(
          userId,
          highlightId,
          storyId,
          position,
          now(),
        );
      if (added) return;

      const existing =
        await repositories.socialStoryArchive.listHighlightItemsOwned(
          userId,
          highlightId,
        );
      if (
        existing?.some(
          (item) => item.story.id === storyId && item.position === position,
        )
      ) {
        return;
      }
      throw new SocialStoryArchiveServiceError(
        'SOCIAL_STORY_HIGHLIGHT_ITEM_INVALID',
      );
    },

    async removeHighlightItem(
      userId: string,
      highlightId: string,
      storyId: string,
    ): Promise<void> {
      const removed =
        await repositories.socialStoryArchive.removeStoryFromHighlight(
          userId,
          highlightId,
          storyId,
          now(),
        );
      if (!removed) {
        throw new SocialStoryArchiveServiceError(
          'SOCIAL_STORY_HIGHLIGHT_ITEM_INVALID',
        );
      }
    },

    async getPushPreference(
      userId: string,
    ): Promise<SocialStoryPushPreferenceDto> {
      const row =
        await repositories.socialStoryExpansion.getPushPreference(userId);
      const requestedEnabled = row?.interactionPushEnabled ?? false;
      return {
        schemaVersion: SOCIAL_STORY_PUSH_PREFERENCE_SCHEMA_VERSION,
        requestedEnabled,
        deliveryProviderAvailable,
        effectiveEnabled: requestedEnabled && deliveryProviderAvailable,
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    },

    async setPushPreference(
      userId: string,
      requestedEnabled: boolean,
    ): Promise<SocialStoryPushPreferenceDto> {
      return repositories.runInTransaction(async (transaction) => {
        const updatedAt = now();
        const row = await transaction.socialStoryExpansion.setPushPreference(
          userId,
          requestedEnabled,
          updatedAt,
        );

        if (!row.interactionPushEnabled) {
          await new SocialStoryPushDeliveryRepository(
            transaction.db,
          ).cancelUndeliveredForUser(userId, updatedAt);
        }

        return {
          schemaVersion: SOCIAL_STORY_PUSH_PREFERENCE_SCHEMA_VERSION,
          requestedEnabled: row.interactionPushEnabled,
          deliveryProviderAvailable,
          effectiveEnabled:
            row.interactionPushEnabled && deliveryProviderAvailable,
          updatedAt: row.updatedAt.toISOString(),
        };
      });
    },
  };
};
