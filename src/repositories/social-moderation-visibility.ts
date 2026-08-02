import {
  and,
  eq,
  notExists,
  type SQL,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { RepositoryDb } from '../db/repository.js';
import { socialModerationRestrictions } from '../schema/social-moderation-restrictions.js';

export type ModerationTargetValue = string | AnyPgColumn;

export const profileIsNotModerationRestricted = (
  db: RepositoryDb,
  userId: ModerationTargetValue,
): SQL =>
  notExists(
    db
      .select({ id: socialModerationRestrictions.id })
      .from(socialModerationRestrictions)
      .where(
        and(
          eq(socialModerationRestrictions.active, true),
          eq(socialModerationRestrictions.targetType, 'profile'),
          eq(socialModerationRestrictions.targetUserId, userId),
        ),
      ),
  );

export const postIsNotModerationRestricted = (
  db: RepositoryDb,
  postId: ModerationTargetValue,
): SQL =>
  notExists(
    db
      .select({ id: socialModerationRestrictions.id })
      .from(socialModerationRestrictions)
      .where(
        and(
          eq(socialModerationRestrictions.active, true),
          eq(socialModerationRestrictions.targetType, 'workout_post'),
          eq(socialModerationRestrictions.postId, postId),
        ),
      ),
  );

export const commentIsNotModerationRestricted = (
  db: RepositoryDb,
  commentId: ModerationTargetValue,
): SQL =>
  notExists(
    db
      .select({ id: socialModerationRestrictions.id })
      .from(socialModerationRestrictions)
      .where(
        and(
          eq(socialModerationRestrictions.active, true),
          eq(socialModerationRestrictions.targetType, 'workout_comment'),
          eq(socialModerationRestrictions.commentId, commentId),
        ),
      ),
  );
