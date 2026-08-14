import type { Database } from '../../db/client.js';
import {
  assertModerationAllowed,
  assertModerationHash,
  ContentModerationError,
  ContentModerationOrchestrator,
  type ContentModerationOrchestratorOptions,
} from '../../modules/content-moderation/index.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  cancelStoryInteractionPush,
  enqueueStoryInteractionPush,
} from '../social-notification/index.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import {
  decodeSocialStoryExpansionCursor,
  encodeSocialStoryExpansionCursor,
} from './social-story-expansion-cursor.js';
import type { SocialStoryExpansionPage } from './social-story-audience-service.js';

export const SOCIAL_STORY_REPLY_SCHEMA_VERSION = 1 as const;

export type SocialStoryReplyDto = {
  schemaVersion: typeof SOCIAL_STORY_REPLY_SCHEMA_VERSION;
  id: string;
  storyId: string;
  author: SocialProfileDto;
  body: string;
  createdAt: string;
};

export type SocialStoryReplyServiceErrorCode =
  | 'SOCIAL_STORY_NOT_FOUND'
  | 'SOCIAL_STORY_REPLY_FORBIDDEN'
  | 'SOCIAL_STORY_REPLY_NOT_FOUND'
  | 'SOCIAL_STORY_REPLY_IDEMPOTENCY_KEY_REUSE'
  | 'SOCIAL_STORY_INVALID_CURSOR';

export class SocialStoryReplyServiceError extends Error {
  constructor(readonly code: SocialStoryReplyServiceErrorCode) {
    super(code);
    this.name = 'SocialStoryReplyServiceError';
  }
}

const requireCursor = (value: string | undefined) => {
  const cursor = decodeSocialStoryExpansionCursor(value);
  if (cursor === null) {
    throw new SocialStoryReplyServiceError('SOCIAL_STORY_INVALID_CURSOR');
  }
  return cursor;
};

export const createSocialStoryReplyService = (
  db: Database,
  options: {
    now?: () => Date;
    contentModeration?: ContentModerationOrchestratorOptions;
    deliveryProviderAvailable?: boolean;
  } = {},
) => {
  const repositories = createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const moderation = options.contentModeration
    ? new ContentModerationOrchestrator(db, options.contentModeration)
    : undefined;

  return {
    async create(
      authorUserId: string,
      storyId: string,
      input: { idempotencyKey: string; body: string },
    ): Promise<SocialStoryReplyDto> {
      const story = await repositories.socialStories.getActiveForViewer(
        authorUserId,
        storyId,
        now(),
      );
      if (!story) {
        throw new SocialStoryReplyServiceError('SOCIAL_STORY_NOT_FOUND');
      }
      if (story.story.userId === authorUserId) {
        throw new SocialStoryReplyServiceError('SOCIAL_STORY_REPLY_FORBIDDEN');
      }

      let body = input.body.trim();
      if (moderation) {
        try {
          const moderated = await moderation.moderateText({
            userId: authorUserId,
            surface: 'story_reply',
            submissionKey: `reply:${storyId}:${input.idempotencyKey}`,
            text: body,
          });
          assertModerationAllowed(moderated.outcome);
          assertModerationHash(
            'story_reply',
            moderated.normalizedText,
            moderated.outcome.contentHash,
          );
          body = moderated.normalizedText;
        } catch (error) {
          if (
            error instanceof ContentModerationError &&
            error.code === 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE'
          ) {
            throw new SocialStoryReplyServiceError(
              'SOCIAL_STORY_REPLY_IDEMPOTENCY_KEY_REUSE',
            );
          }
          throw error;
        }
      }

      const reply = await repositories.runInTransaction(async (transaction) => {
        // Moderation can involve an external provider. Re-check Story authority
        // inside the write transaction so expiry, deletion, block or audience
        // changes that happen while moderation is in flight cannot create a
        // reply on a Story that is no longer readable by this author.
        const currentStory = await transaction.socialStories.getActiveForViewer(
          authorUserId,
          storyId,
          now(),
        );
        if (!currentStory || currentStory.story.userId !== story.story.userId) {
          throw new SocialStoryReplyServiceError('SOCIAL_STORY_NOT_FOUND');
        }
        if (currentStory.story.userId === authorUserId) {
          throw new SocialStoryReplyServiceError(
            'SOCIAL_STORY_REPLY_FORBIDDEN',
          );
        }

        const row = await transaction.socialStoryExpansion.createReply({
          storyId,
          authorUserId,
          idempotencyKey: input.idempotencyKey,
          body,
          createdAt: now(),
        });
        if (row.body !== body) {
          throw new SocialStoryReplyServiceError(
            'SOCIAL_STORY_REPLY_IDEMPOTENCY_KEY_REUSE',
          );
        }
        const notification = await transaction.socialNotifications.create({
          userId: currentStory.story.userId,
          actorUserId: authorUserId,
          type: 'story_reply',
          storyId,
          dedupeKey: `story-reply:${row.id}`,
        });
        await enqueueStoryInteractionPush(transaction, notification, storyId, {
          deliveryProviderAvailable: options.deliveryProviderAvailable,
          now,
        });
        return row;
      });

      const author =
        await repositories.socialProfiles.getByUserId(authorUserId);
      if (!author) {
        throw new SocialStoryReplyServiceError('SOCIAL_STORY_REPLY_NOT_FOUND');
      }
      return {
        schemaVersion: SOCIAL_STORY_REPLY_SCHEMA_VERSION,
        id: reply.id,
        storyId: reply.storyId,
        author: toSocialProfileDto(author),
        body: reply.body,
        createdAt: reply.createdAt.toISOString(),
      };
    },

    async listOwned(
      ownerUserId: string,
      storyId: string,
      input: { limit: number; cursor?: string },
    ): Promise<SocialStoryExpansionPage<SocialStoryReplyDto>> {
      const rows = await repositories.socialStoryExpansion.listRepliesOwned(
        ownerUserId,
        storyId,
        input.limit + 1,
        requireCursor(input.cursor),
      );
      if (!rows) {
        throw new SocialStoryReplyServiceError('SOCIAL_STORY_NOT_FOUND');
      }
      const pageRows = rows.slice(0, input.limit);
      return {
        schemaVersion: 1,
        items: pageRows.map((row) => ({
          schemaVersion: SOCIAL_STORY_REPLY_SCHEMA_VERSION,
          id: row.reply.id,
          storyId: row.reply.storyId,
          author: toSocialProfileDto(row.author),
          body: row.reply.body,
          createdAt: row.reply.createdAt.toISOString(),
        })),
        nextCursor:
          rows.length > input.limit && pageRows.length > 0
            ? encodeSocialStoryExpansionCursor({
                createdAt: pageRows[pageRows.length - 1]!.reply.createdAt,
                id: pageRows[pageRows.length - 1]!.reply.id,
              })
            : null,
      };
    },

    async deleteOwn(authorUserId: string, replyId: string): Promise<void> {
      await repositories.runInTransaction(async (transaction) => {
        const target = await transaction.socialStoryExpansion.getReplyForAuthor(
          replyId,
          authorUserId,
        );
        if (!target) {
          throw new SocialStoryReplyServiceError(
            'SOCIAL_STORY_REPLY_NOT_FOUND',
          );
        }
        const deleted = await transaction.socialStoryExpansion.deleteReplyOwn(
          replyId,
          authorUserId,
          now(),
        );
        if (!deleted) {
          throw new SocialStoryReplyServiceError(
            'SOCIAL_STORY_REPLY_NOT_FOUND',
          );
        }
        const notification =
          await transaction.socialNotifications.deleteByDedupeKey(
            target.storyOwnerUserId,
            `story-reply:${replyId}`,
          );
        await cancelStoryInteractionPush(transaction, notification, now());
      });
    },
  };
};
