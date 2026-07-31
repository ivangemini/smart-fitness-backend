import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import type {
  ModerationCategorySignal,
  ModerationDecision,
  ModerationFailureCode,
  ModerationReasonCode,
  ModerationTerminalState,
  TextModerationSurface,
} from '../modules/content-moderation/contracts.js';
import {
  socialContentModerationRuns,
  type SocialContentModerationRunRow,
} from '../schema/social-content-moderation-runs.js';

export type CreateSocialContentModerationRunInput = {
  userId: string;
  surface: TextModerationSurface;
  submissionKey: string;
  contentHash: string;
  schemaVersion: number;
  policyVersion: string;
  providerIdentifier: string | null;
  modelIdentifier: string | null;
  categoryResults: ModerationCategorySignal[];
  decision: ModerationDecision;
  reasonCodes: ModerationReasonCode[];
  attempts: number;
  latencyMs: number;
  terminalState: ModerationTerminalState;
  failureCode: ModerationFailureCode | null;
};

export class SocialContentModerationRunRepository extends BaseRepository {
  async getBySubmission(
    userId: string,
    surface: TextModerationSurface,
    submissionKey: string,
  ): Promise<SocialContentModerationRunRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialContentModerationRuns)
        .where(
          and(
            eq(socialContentModerationRuns.userId, userId),
            eq(socialContentModerationRuns.surface, surface),
            eq(socialContentModerationRuns.submissionKey, submissionKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned social content moderation run');
  }

  async createTerminal(
    input: CreateSocialContentModerationRunInput,
  ): Promise<SocialContentModerationRunRow> {
    return this.execute(async () => {
      const terminalTimestamp = new Date();
      const [created] = await this.db
        .insert(socialContentModerationRuns)
        .values({
          ...input,
          createdAt: terminalTimestamp,
          finishedAt: terminalTimestamp,
        })
        .onConflictDoNothing({
          target: [
            socialContentModerationRuns.userId,
            socialContentModerationRuns.surface,
            socialContentModerationRuns.submissionKey,
          ],
        })
        .returning();
      if (created) return created;

      const existing = await this.getBySubmission(
        input.userId,
        input.surface,
        input.submissionKey,
      );
      if (!existing) {
        throw new Error('Moderation run insert returned no owned row');
      }
      return existing;
    }, 'Failed to persist social content moderation run');
  }
}
