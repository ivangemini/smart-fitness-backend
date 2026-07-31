import { sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { socialWriteRateLimits } from '../schema/social-write-rate-limits.js';

export type ConsumeSocialWriteRateLimitInput = {
  userId: string;
  policyKey: string;
  windowSeconds: number;
  windowStartedAt: Date;
};

export type SocialWriteRateLimitUsage = {
  requestCount: number;
};

export class SocialWriteRateLimitRepository extends BaseRepository {
  async consume(
    input: ConsumeSocialWriteRateLimitInput,
  ): Promise<SocialWriteRateLimitUsage> {
    return this.execute(async () => {
      const [usage] = await this.db
        .insert(socialWriteRateLimits)
        .values({
          userId: input.userId,
          policyKey: input.policyKey,
          windowSeconds: input.windowSeconds,
          windowStartedAt: input.windowStartedAt,
          requestCount: 1,
        })
        .onConflictDoUpdate({
          target: [
            socialWriteRateLimits.userId,
            socialWriteRateLimits.policyKey,
          ],
          set: {
            windowSeconds: input.windowSeconds,
            windowStartedAt: input.windowStartedAt,
            requestCount: sql<number>`case
              when ${socialWriteRateLimits.windowSeconds} = ${input.windowSeconds}
                and ${socialWriteRateLimits.windowStartedAt} = ${input.windowStartedAt}
              then ${socialWriteRateLimits.requestCount} + 1
              else 1
            end`,
            updatedAt: sql`now()`,
          },
        })
        .returning({ requestCount: socialWriteRateLimits.requestCount });

      if (!usage) throw new Error('Rate-limit usage was not returned');
      return usage;
    }, 'Failed to consume social write rate limit');
  }
}
