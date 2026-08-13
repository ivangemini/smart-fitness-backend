import type { Database } from '../../db/client.js';
import {
  createRepositoryLayer,
  type SocialNotificationListRow,
} from '../../repositories/index.js';
import type { SocialNotificationRow } from '../../schema/social-notifications.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';

export type SocialNotificationDto = {
  schemaVersion: 1;
  id: string;
  type:
    | 'follow_request'
    | 'follow_accepted'
    | 'workout_reaction'
    | 'workout_comment'
    | 'story_like'
    | 'story_reaction'
    | 'story_reply';
  actor: SocialProfileDto;
  postId: string | null;
  commentId: string | null;
  storyId: string | null;
  readAt: string | null;
  createdAt: string;
};

export type SocialNotificationPageDto = {
  schemaVersion: 1;
  items: SocialNotificationDto[];
  nextCursor: string | null;
};

export type SocialNotificationServiceErrorCode =
  'SOCIAL_NOTIFICATION_INVALID_CURSOR' | 'SOCIAL_NOTIFICATION_NOT_FOUND';

export class SocialNotificationServiceError extends Error {
  constructor(readonly code: SocialNotificationServiceErrorCode) {
    super(code);
    this.name = 'SocialNotificationServiceError';
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const encodeCursor = (row: SocialNotificationRow): string =>
  Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url');

const decodeCursor = (
  value: string | undefined,
): { createdAt: Date; id: string } | undefined => {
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
    throw new SocialNotificationServiceError(
      'SOCIAL_NOTIFICATION_INVALID_CURSOR',
    );
  }
};

const toDto = ({
  notification,
  actor,
}: SocialNotificationListRow): SocialNotificationDto => ({
  schemaVersion: 1,
  id: notification.id,
  type: notification.type,
  actor: toSocialProfileDto(actor),
  postId: notification.postId,
  commentId: notification.commentId,
  storyId: notification.storyId,
  readAt: notification.readAt?.toISOString() ?? null,
  createdAt: notification.createdAt.toISOString(),
});

export type SocialNotificationService = {
  list(
    userId: string,
    input: { limit: number; cursor?: string },
  ): Promise<SocialNotificationPageDto>;
  markRead(
    userId: string,
    notificationId: string,
  ): Promise<SocialNotificationDto>;
};

export const createSocialNotificationService = (
  db: Database,
): SocialNotificationService => {
  const repositories = createRepositoryLayer(db);

  return {
    async list(userId, input) {
      const rows = await repositories.socialNotifications.listByUserId(
        userId,
        input.limit + 1,
        decodeCursor(input.cursor),
      );
      const hasMore = rows.length > input.limit;
      const pageRows = rows.slice(0, input.limit);
      return {
        schemaVersion: 1,
        items: pageRows.map(toDto),
        nextCursor:
          hasMore && pageRows.length > 0
            ? encodeCursor(pageRows[pageRows.length - 1]!.notification)
            : null,
      };
    },

    async markRead(userId, notificationId) {
      const current = await repositories.socialNotifications.getByIdForUser(
        userId,
        notificationId,
      );
      if (!current) {
        throw new SocialNotificationServiceError(
          'SOCIAL_NOTIFICATION_NOT_FOUND',
        );
      }
      const marked = await repositories.socialNotifications.markRead(
        userId,
        notificationId,
      );
      if (!marked) {
        throw new SocialNotificationServiceError(
          'SOCIAL_NOTIFICATION_NOT_FOUND',
        );
      }
      const row = await repositories.socialNotifications.getByIdForUser(
        userId,
        notificationId,
      );
      if (!row) {
        throw new SocialNotificationServiceError(
          'SOCIAL_NOTIFICATION_NOT_FOUND',
        );
      }
      return toDto(row);
    },
  };
};
