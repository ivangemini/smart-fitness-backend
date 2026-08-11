import type { Database } from '../../db/client.js';
import {
  assertModerationAllowed,
  assertModerationHash,
  ContentModerationError,
  ContentModerationOrchestrator,
  type ContentModerationOrchestratorOptions,
} from '../../modules/content-moderation/index.js';
import {
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
} from '../../modules/social-media/contracts.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import type { SocialStoryFeedRow } from '../../repositories/social-story-repository.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import {
  decodeSocialStoryCursor,
  encodeSocialStoryCursor,
} from './social-story-cursor.js';
import {
  deleteAttachedStoryMedia,
  requireAttachableStoryMedia,
  type SocialStoryMediaInput,
} from './social-story-media.js';

export const SOCIAL_STORY_SCHEMA_VERSION = 1 as const;
export const SOCIAL_STORY_CAPTION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_STORY_EXPIRY_BATCH = 100;

export type CreateSocialStoryInput = {
  idempotencyKey: string;
  caption?: string | null;
  image: SocialStoryMediaInput;
};

export type SocialStoryDto = {
  schemaVersion: typeof SOCIAL_STORY_SCHEMA_VERSION;
  id: string;
  author: SocialProfileDto;
  image: SocialMediaPublicDescriptor;
  viewed: boolean;
  createdAt: string;
  expiresAt: string;
};

export type SocialStoryCaptionDto = {
  schemaVersion: typeof SOCIAL_STORY_CAPTION_SCHEMA_VERSION;
  storyId: string;
  caption: string | null;
};

export type SocialStoryPageDto = {
  items: SocialStoryDto[];
  nextCursor: string | null;
};

export type SocialStoryServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_STORY_NOT_FOUND'
  | 'SOCIAL_STORY_INVALID_CURSOR'
  | 'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE'
  | 'SOCIAL_STORY_MEDIA_INVALID_DESCRIPTOR';

export class SocialStoryServiceError extends Error {
  constructor(readonly code: SocialStoryServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryServiceError';
  }
}

export type SocialStoryServiceOptions = {
  now?: () => Date;
  contentModeration?: ContentModerationOrchestratorOptions;
};

export type SocialStoryService = {
  create(
    userId: string,
    input: CreateSocialStoryInput,
  ): Promise<SocialStoryDto>;
  get(viewerUserId: string, storyId: string): Promise<SocialStoryDto>;
  getCaption(
    viewerUserId: string,
    storyId: string,
  ): Promise<SocialStoryCaptionDto>;
  listHome(
    viewerUserId: string,
    input: { limit: number; cursor?: string },
  ): Promise<SocialStoryPageDto>;
  markViewed(viewerUserId: string, storyId: string): Promise<void>;
  deleteOwn(userId: string, storyId: string): Promise<void>;
  expireDue(limit?: number): Promise<number>;
};

const normalizeCaption = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const caption = value.trim();
  return caption || null;
};

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<SocialProfileRow> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) throw new SocialStoryServiceError('SOCIAL_PROFILE_REQUIRED');
  return profile;
};

const parseImage = (row: SocialStoryFeedRow): SocialMediaPublicDescriptor => {
  const parsed = socialMediaPublicDescriptorSchema.safeParse(row.image);
  if (
    !parsed.success ||
    parsed.data.assetType !== 'story_image' ||
    parsed.data.assetId !== row.story.mediaAssetId
  ) {
    throw new SocialStoryServiceError('SOCIAL_STORY_MEDIA_INVALID_DESCRIPTOR');
  }
  return parsed.data;
};

const toDto = (row: SocialStoryFeedRow): SocialStoryDto => ({
  schemaVersion: SOCIAL_STORY_SCHEMA_VERSION,
  id: row.story.id,
  author: toSocialProfileDto(row.author),
  image: parseImage(row),
  viewed: row.viewedAt !== null,
  createdAt: row.story.createdAt.toISOString(),
  expiresAt: row.story.expiresAt.toISOString(),
});

const toCaptionDto = (row: SocialStoryFeedRow): SocialStoryCaptionDto => ({
  schemaVersion: SOCIAL_STORY_CAPTION_SCHEMA_VERSION,
  storyId: row.story.id,
  caption: row.story.caption,
});

const requireCursor = (value: string | undefined) => {
  const cursor = decodeSocialStoryCursor(value);
  if (cursor === null) {
    throw new SocialStoryServiceError('SOCIAL_STORY_INVALID_CURSOR');
  }
  return cursor;
};

const requireExpiryLimit = (limit: number): number => {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_STORY_EXPIRY_BATCH) {
    throw new Error('Story expiry batch limit is invalid');
  }
  return limit;
};

export const createSocialStoryService = (
  db: Database,
  options: SocialStoryServiceOptions = {},
): SocialStoryService => {
  const repositories = createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const moderation = options.contentModeration
    ? new ContentModerationOrchestrator(db, options.contentModeration)
    : undefined;

  const expireDue = async (limit = 25): Promise<number> => {
    const batchLimit = requireExpiryLimit(limit);
    const expiredAt = now();
    const candidates = await repositories.socialStories.listExpired(
      expiredAt,
      batchLimit,
    );
    let expiredCount = 0;
    for (const candidate of candidates) {
      const expired = await repositories.runInTransaction(
        async (transaction) => {
          const story = await transaction.socialStories.getOwnedById(
            candidate.id,
            candidate.userId,
          );
          if (!story || story.expiresAt.getTime() > expiredAt.getTime()) {
            return false;
          }
          await deleteAttachedStoryMedia(
            transaction,
            story,
            expiredAt,
            'retention_expired',
          );
          return transaction.socialStories.softDeleteOwned(
            story.id,
            story.userId,
            expiredAt,
          );
        },
      );
      if (expired) expiredCount += 1;
    }
    return expiredCount;
  };

  return {
    async create(userId, input) {
      await requireProfile(repositories, userId);
      const currentTime = now();
      let caption = normalizeCaption(input.caption);

      if (caption && moderation) {
        try {
          const moderated = await moderation.moderateText({
            userId,
            surface: 'story_caption',
            submissionKey: `caption:${input.idempotencyKey}`,
            text: caption,
          });
          assertModerationAllowed(moderated.outcome);
          assertModerationHash(
            'story_caption',
            moderated.normalizedText,
            moderated.outcome.contentHash,
          );
          caption = moderated.normalizedText;
        } catch (error) {
          if (
            error instanceof ContentModerationError &&
            error.code === 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE'
          ) {
            throw new SocialStoryServiceError(
              'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE',
            );
          }
          throw error;
        }
      }

      const replay = await repositories.socialStories.getByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (replay) {
        if (
          replay.mediaAssetId !== input.image.assetId ||
          replay.caption !== caption
        ) {
          throw new SocialStoryServiceError(
            'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE',
          );
        }
        const visible = await repositories.socialStories.getActiveForViewer(
          userId,
          replay.id,
          currentTime,
        );
        if (!visible) {
          throw new SocialStoryServiceError('SOCIAL_STORY_NOT_FOUND');
        }
        return toDto(visible);
      }

      const story = await repositories.runInTransaction(async (transaction) => {
        const concurrent = await transaction.socialStories.getByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
        if (concurrent) {
          if (
            concurrent.mediaAssetId !== input.image.assetId ||
            concurrent.caption !== caption
          ) {
            throw new SocialStoryServiceError(
              'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE',
            );
          }
          return concurrent;
        }
        const media = await requireAttachableStoryMedia(
          transaction,
          userId,
          input.image,
        );
        return transaction.socialStories.create({
          userId,
          mediaAssetId: media.id,
          idempotencyKey: input.idempotencyKey,
          caption,
          createdAt: currentTime,
          expiresAt: new Date(currentTime.getTime() + SOCIAL_STORY_LIFETIME_MS),
        });
      });
      const visible = await repositories.socialStories.getActiveForViewer(
        userId,
        story.id,
        currentTime,
      );
      if (!visible) {
        throw new SocialStoryServiceError(
          'SOCIAL_STORY_MEDIA_INVALID_DESCRIPTOR',
        );
      }
      return toDto(visible);
    },

    async get(viewerUserId, storyId) {
      const row = await repositories.socialStories.getActiveForViewer(
        viewerUserId,
        storyId,
        now(),
      );
      if (!row) throw new SocialStoryServiceError('SOCIAL_STORY_NOT_FOUND');
      return toDto(row);
    },

    async getCaption(viewerUserId, storyId) {
      const row = await repositories.socialStories.getActiveForViewer(
        viewerUserId,
        storyId,
        now(),
      );
      if (!row) throw new SocialStoryServiceError('SOCIAL_STORY_NOT_FOUND');
      return toCaptionDto(row);
    },

    async listHome(viewerUserId, input) {
      await expireDue(MAX_STORY_EXPIRY_BATCH);
      const rows = await repositories.socialStories.listHome(
        viewerUserId,
        now(),
        input.limit + 1,
        requireCursor(input.cursor),
      );
      const hasMore = rows.length > input.limit;
      const pageRows = rows.slice(0, input.limit);
      return {
        items: pageRows.map(toDto),
        nextCursor:
          hasMore && pageRows.length > 0
            ? encodeSocialStoryCursor(pageRows[pageRows.length - 1]!.story)
            : null,
      };
    },

    async markViewed(viewerUserId, storyId) {
      const viewedAt = now();
      const row = await repositories.socialStories.getActiveForViewer(
        viewerUserId,
        storyId,
        viewedAt,
      );
      if (!row) throw new SocialStoryServiceError('SOCIAL_STORY_NOT_FOUND');
      await repositories.socialStories.markViewed(
        storyId,
        viewerUserId,
        viewedAt,
      );
    },

    async deleteOwn(userId, storyId) {
      const deletedAt = now();
      const deleted = await repositories.runInTransaction(
        async (transaction) => {
          const story = await transaction.socialStories.getOwnedById(
            storyId,
            userId,
          );
          if (!story) return false;
          await deleteAttachedStoryMedia(
            transaction,
            story,
            deletedAt,
            'user_deleted',
          );
          return transaction.socialStories.softDeleteOwned(
            storyId,
            userId,
            deletedAt,
          );
        },
      );
      if (!deleted) {
        throw new SocialStoryServiceError('SOCIAL_STORY_NOT_FOUND');
      }
    },

    expireDue,
  };
};
