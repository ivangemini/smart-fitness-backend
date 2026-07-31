import { and, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';
import {
  assertNonEmptyString,
  NotFoundRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import {
  SOCIAL_PROFILE_VISIBILITIES,
  socialProfiles,
  type SocialProfileRow,
  type SocialProfileVisibility,
} from '../schema/social-profiles.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'api',
  'auth',
  'moderator',
  'peptonio',
  'smartfitness',
  'support',
  'system',
]);

export type CreateSocialProfileInput = {
  userId: string;
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  visibility?: SocialProfileVisibility;
};

export type UpdateSocialProfileInput = {
  username?: string;
  displayName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  visibility?: SocialProfileVisibility;
};

export const normalizeSocialUsername = (value: string): string => {
  const username = assertNonEmptyString(value, 'username').toLowerCase();
  if (!USERNAME_PATTERN.test(username) || RESERVED_USERNAMES.has(username)) {
    throw new ValidationRepositoryError('Invalid social username', {
      field: 'username',
    });
  }
  return username;
};

const normalizeDisplayName = (value: string): string => {
  const displayName = assertNonEmptyString(value, 'displayName');
  if (displayName.length > 80) {
    throw new ValidationRepositoryError('Display name is too long', {
      field: 'displayName',
    });
  }
  return displayName;
};

const normalizeBio = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const bio = value.trim();
  if (bio.length > 280) {
    throw new ValidationRepositoryError('Bio is too long', { field: 'bio' });
  }
  return bio || null;
};

const assertVisibility = (
  value: SocialProfileVisibility,
): SocialProfileVisibility => {
  if (!SOCIAL_PROFILE_VISIBILITIES.includes(value)) {
    throw new ValidationRepositoryError('Invalid social profile visibility', {
      field: 'visibility',
    });
  }
  return value;
};

export class SocialProfileRepository extends BaseRepository {
  async create(input: CreateSocialProfileInput): Promise<SocialProfileRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialProfiles)
        .values({
          userId: input.userId,
          username: normalizeSocialUsername(input.username),
          displayName: normalizeDisplayName(input.displayName),
          bio: normalizeBio(input.bio),
          avatarUrl: input.avatarUrl ?? null,
          visibility: assertVisibility(input.visibility ?? 'public'),
        })
        .returning();

      return this.requireRow(
        row,
        new ValidationRepositoryError('Failed to create social profile'),
      );
    }, 'Failed to create social profile');
  }

  async getByUserId(userId: string): Promise<SocialProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialProfiles)
        .where(
          and(
            eq(socialProfiles.userId, userId),
            profileIsNotModerationRestricted(this.db, socialProfiles.userId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social profile by user');
  }

  async getByUserIdIncludingRestricted(
    userId: string,
  ): Promise<SocialProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialProfiles)
        .where(eq(socialProfiles.userId, userId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load social profile by user');
  }

  async getByUsername(username: string): Promise<SocialProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialProfiles)
        .where(
          and(
            eq(socialProfiles.username, normalizeSocialUsername(username)),
            profileIsNotModerationRestricted(this.db, socialProfiles.userId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load visible social profile by username');
  }

  async getByUsernameIncludingRestricted(
    username: string,
  ): Promise<SocialProfileRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialProfiles)
        .where(eq(socialProfiles.username, normalizeSocialUsername(username)))
        .limit(1);
      return row ?? null;
    }, 'Failed to load social profile by username');
  }

  async updateByUserId(
    userId: string,
    input: UpdateSocialProfileInput,
  ): Promise<SocialProfileRow> {
    return this.execute(async () => {
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (input.username !== undefined) {
        patch.username = normalizeSocialUsername(input.username);
      }
      if (input.displayName !== undefined) {
        patch.displayName = normalizeDisplayName(input.displayName);
      }
      if (input.bio !== undefined) {
        patch.bio = normalizeBio(input.bio);
      }
      if (input.avatarUrl !== undefined) {
        patch.avatarUrl = input.avatarUrl;
      }
      if (input.visibility !== undefined) {
        patch.visibility = assertVisibility(input.visibility);
      }

      if (Object.keys(patch).length === 1) {
        throw new ValidationRepositoryError(
          'At least one social profile field must be provided',
        );
      }

      const [row] = await this.db
        .update(socialProfiles)
        .set(patch)
        .where(
          and(
            eq(socialProfiles.userId, userId),
            profileIsNotModerationRestricted(this.db, socialProfiles.userId),
          ),
        )
        .returning();

      return this.requireRow(
        row,
        new NotFoundRepositoryError('Social profile not found', { userId }),
      );
    }, 'Failed to update social profile');
  }
}
