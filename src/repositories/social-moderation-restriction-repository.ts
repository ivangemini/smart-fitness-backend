import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  socialModerationRestrictionActions,
  socialModerationRestrictions,
  type SocialModerationHideReason,
  type SocialModerationRestoreReason,
  type SocialModerationRestrictionReason,
  type SocialModerationRestrictionRow,
  type SocialModerationRestrictionTargetType,
} from '../schema/social-moderation-restrictions.js';

export type CreateSocialModerationRestrictionInput = {
  targetType: SocialModerationRestrictionTargetType;
  targetUserId: string;
  postId: string | null;
  commentId: string | null;
  sourceReportId: string;
  targetKey: string;
  operatorId: string;
  reason: SocialModerationHideReason;
};

export type AppendSocialModerationRestrictionActionInput = {
  restrictionId: string;
  sourceReportId: string;
  operatorId: string;
  action: 'hide' | 'restore';
  reasonCode: SocialModerationRestrictionReason;
};

export class SocialModerationRestrictionRepository extends BaseRepository {
  async getByTargetKey(
    targetKey: string,
  ): Promise<SocialModerationRestrictionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialModerationRestrictions)
        .where(eq(socialModerationRestrictions.targetKey, targetKey))
        .limit(1);
      return row ?? null;
    }, 'Failed to load social moderation restriction');
  }

  async create(
    input: CreateSocialModerationRestrictionInput,
  ): Promise<SocialModerationRestrictionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialModerationRestrictions)
        .values({
          targetType: input.targetType,
          targetUserId: input.targetUserId,
          postId: input.postId,
          commentId: input.commentId,
          sourceReportId: input.sourceReportId,
          targetKey: input.targetKey,
          active: true,
          hiddenBy: input.operatorId,
          hiddenReason: input.reason,
        })
        .onConflictDoNothing({
          target: socialModerationRestrictions.targetKey,
        })
        .returning();
      return row ?? null;
    }, 'Failed to create social moderation restriction');
  }

  async reactivateIfInactive(
    targetKey: string,
    sourceReportId: string,
    operatorId: string,
    reason: SocialModerationHideReason,
  ): Promise<SocialModerationRestrictionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialModerationRestrictions)
        .set({
          active: true,
          sourceReportId,
          hiddenBy: operatorId,
          hiddenReason: reason,
          hiddenAt: new Date(),
          restoredBy: null,
          restoreReason: null,
          restoredAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(socialModerationRestrictions.targetKey, targetKey),
            eq(socialModerationRestrictions.active, false),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to reactivate social moderation restriction');
  }

  async restoreIfActive(
    targetKey: string,
    operatorId: string,
    reason: SocialModerationRestoreReason,
  ): Promise<SocialModerationRestrictionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialModerationRestrictions)
        .set({
          active: false,
          restoredBy: operatorId,
          restoreReason: reason,
          restoredAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(socialModerationRestrictions.targetKey, targetKey),
            eq(socialModerationRestrictions.active, true),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to restore social moderation restriction');
  }

  async appendAction(
    input: AppendSocialModerationRestrictionActionInput,
  ): Promise<void> {
    return this.execute(async () => {
      await this.db.insert(socialModerationRestrictionActions).values(input);
    }, 'Failed to append social moderation restriction action');
  }
}
