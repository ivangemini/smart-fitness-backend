import type { RepositoryDb } from '../../db/repository.js';
import { createRepositoryLayer } from '../../repositories/index.js';

export const SOCIAL_WRITE_RATE_LIMIT_ACTIONS = [
  'profile_update',
  'follow_create',
  'workout_post_create',
  'story_create',
  'reaction_toggle',
  'comment_create',
  'report_create',
  'media_upload_create',
  'media_upload_complete',
  'media_appeal_create',
] as const;

export type SocialWriteRateLimitAction =
  (typeof SOCIAL_WRITE_RATE_LIMIT_ACTIONS)[number];

type SocialWriteRateLimitPolicy = {
  policyKey: string;
  limit: number;
  windowSeconds: number;
};

const POLICIES: Record<
  SocialWriteRateLimitAction,
  readonly SocialWriteRateLimitPolicy[]
> = {
  profile_update: [
    { policyKey: 'profile_update_hour', limit: 30, windowSeconds: 3600 },
  ],
  follow_create: [
    { policyKey: 'follow_create_10m', limit: 30, windowSeconds: 600 },
    { policyKey: 'follow_create_day', limit: 200, windowSeconds: 86400 },
  ],
  workout_post_create: [
    { policyKey: 'workout_post_create_hour', limit: 10, windowSeconds: 3600 },
    { policyKey: 'workout_post_create_day', limit: 30, windowSeconds: 86400 },
  ],
  story_create: [
    { policyKey: 'story_create_hour', limit: 20, windowSeconds: 3600 },
    { policyKey: 'story_create_day', limit: 50, windowSeconds: 86400 },
  ],
  reaction_toggle: [
    { policyKey: 'reaction_toggle_10m', limit: 120, windowSeconds: 600 },
    { policyKey: 'reaction_toggle_day', limit: 500, windowSeconds: 86400 },
  ],
  comment_create: [
    { policyKey: 'comment_create_10m', limit: 20, windowSeconds: 600 },
    { policyKey: 'comment_create_day', limit: 100, windowSeconds: 86400 },
  ],
  report_create: [
    { policyKey: 'report_create_10m', limit: 10, windowSeconds: 600 },
    { policyKey: 'report_create_day', limit: 50, windowSeconds: 86400 },
  ],
  media_upload_create: [
    { policyKey: 'media_upload_create_10m', limit: 5, windowSeconds: 600 },
    { policyKey: 'media_upload_create_day', limit: 20, windowSeconds: 86400 },
  ],
  media_upload_complete: [
    { policyKey: 'media_upload_complete_10m', limit: 10, windowSeconds: 600 },
    { policyKey: 'media_upload_complete_day', limit: 40, windowSeconds: 86400 },
  ],
  media_appeal_create: [
    { policyKey: 'media_appeal_create_day', limit: 5, windowSeconds: 86400 },
  ],
};

export class SocialWriteRateLimitServiceError extends Error {
  readonly code = 'SOCIAL_RATE_LIMITED' as const;

  constructor(
    readonly action: SocialWriteRateLimitAction,
    readonly retryAfterSeconds: number,
  ) {
    super('Social write rate limit exceeded');
    this.name = 'SocialWriteRateLimitServiceError';
  }
}

const getWindowStartedAt = (now: Date, windowSeconds: number): Date => {
  const windowMs = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
};

const getRetryAfterSeconds = (
  now: Date,
  windowStartedAt: Date,
  windowSeconds: number,
): number =>
  Math.max(
    1,
    Math.ceil(
      (windowStartedAt.getTime() + windowSeconds * 1000 - now.getTime()) / 1000,
    ),
  );

export class SocialWriteRateLimitService {
  constructor(
    private readonly db: RepositoryDb,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async consume(
    userId: string,
    action: SocialWriteRateLimitAction,
  ): Promise<void> {
    const now = this.now();
    const repositories = createRepositoryLayer(this.db);

    await repositories.runInTransaction(async (transaction) => {
      for (const policy of POLICIES[action]) {
        const windowStartedAt = getWindowStartedAt(now, policy.windowSeconds);
        const usage = await transaction.socialWriteRateLimits.consume({
          userId,
          policyKey: policy.policyKey,
          windowSeconds: policy.windowSeconds,
          windowStartedAt,
        });
        if (usage.requestCount > policy.limit) {
          throw new SocialWriteRateLimitServiceError(
            action,
            getRetryAfterSeconds(now, windowStartedAt, policy.windowSeconds),
          );
        }
      }
    });
  }
}

export const createSocialWriteRateLimitService = (
  db: RepositoryDb,
): SocialWriteRateLimitService => new SocialWriteRateLimitService(db);
