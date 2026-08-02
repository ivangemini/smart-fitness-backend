import type { Database } from '../../db/client.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  NotFoundRepositoryError,
  ValidationRepositoryError,
} from '../../lib/repository-errors.js';
import type { UserRow } from '../../schema/users.js';
import type { UpdateUserInput } from '../../repositories/user-repository.js';

export type ProfileDto = {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UpdateProfileInput = {
  displayName?: string | null;
  avatarUrl?: string | null;
};

export type ProfileService = {
  getProfile: (userId: string) => Promise<ProfileDto>;
  updateProfile: (
    userId: string,
    input: UpdateProfileInput,
  ) => Promise<ProfileDto>;
};

const toProfileDto = (user: UserRow): ProfileDto => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName ?? null,
  avatarUrl: user.avatarUrl ?? null,
  createdAt: user.createdAt.toISOString(),
  updatedAt: user.updatedAt.toISOString(),
});

const assertUserExists = (user: UserRow | null, userId: string): UserRow => {
  if (!user) {
    throw new NotFoundRepositoryError('User not found', { userId });
  }

  return user;
};

const assertUpdateProvided = (input: UpdateProfileInput): void => {
  const hasDisplayName = input.displayName !== undefined;
  const hasAvatarUrl = input.avatarUrl !== undefined;

  if (!hasDisplayName && !hasAvatarUrl) {
    throw new ValidationRepositoryError(
      'At least one profile field must be provided',
      {
        allowedFields: ['displayName', 'avatarUrl'],
      },
    );
  }
};

export const createProfileService = (db: Database): ProfileService => {
  const repositories = createRepositoryLayer(db);

  return {
    getProfile: async (userId: string): Promise<ProfileDto> => {
      const user = await repositories.users.getById(userId);
      return toProfileDto(assertUserExists(user, userId));
    },

    updateProfile: async (
      userId: string,
      input: UpdateProfileInput,
    ): Promise<ProfileDto> => {
      assertUpdateProvided(input);

      const update: { displayName?: string | null; avatarUrl?: string | null } =
        {};
      if (input.displayName !== undefined) {
        update.displayName = input.displayName;
      }
      if (input.avatarUrl !== undefined) {
        update.avatarUrl = input.avatarUrl;
      }

      const updated = await repositories.users.update(
        userId,
        update as UpdateUserInput,
      );
      return toProfileDto(updated);
    },
  };
};
