import { and, eq, isNull, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ConflictRepositoryError,
  NotFoundRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { users, type UserRow } from '../schema/users.js';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

export type UpdateUserInput = {
  email?: string;
  passwordHash?: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  expectedRevision?: number | bigint;
};

export type GetUserOptions = {
  includeDeleted?: boolean;
};

export const normalizeEmail = (email: string): string =>
  assertNonEmptyString(email, 'email').toLowerCase();

export class UserRepository extends BaseRepository {
  async createUser(input: CreateUserInput): Promise<UserRow> {
    return this.execute(async () => {
      const email = normalizeEmail(input.email);
      const passwordHash = assertNonEmptyString(
        input.passwordHash,
        'passwordHash',
      );

      const [row] = await this.db
        .insert(users)
        .values({
          email,
          passwordHash,
          displayName: input.displayName ?? null,
          avatarUrl: input.avatarUrl ?? null,
        })
        .returning();

      return this.requireRow(
        row,
        new ValidationRepositoryError('Failed to create user', { email }),
      );
    }, 'Failed to create user');
  }

  async getById(
    userId: string,
    options: GetUserOptions = {},
  ): Promise<UserRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!row) {
        return null;
      }

      if (!options.includeDeleted && row.deletedAt) {
        return null;
      }

      return row;
    }, 'Failed to load user by id');
  }

  async getByEmail(
    email: string,
    options: GetUserOptions = {},
  ): Promise<UserRow | null> {
    return this.execute(async () => {
      const normalizedEmail = normalizeEmail(email);
      const [row] = await this.db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (!row) {
        return null;
      }

      if (!options.includeDeleted && row.deletedAt) {
        return null;
      }

      return row;
    }, 'Failed to load user by email');
  }

  async update(userId: string, input: UpdateUserInput): Promise<UserRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(input.expectedRevision);
      const patch: Record<string, unknown> = {
        updatedAt: new Date(),
        revision: sql`${users.revision} + 1`,
      };

      if (input.email !== undefined) {
        patch.email = normalizeEmail(input.email);
      }
      if (input.passwordHash !== undefined) {
        patch.passwordHash = assertNonEmptyString(
          input.passwordHash,
          'passwordHash',
        );
      }
      if (input.displayName !== undefined) {
        patch.displayName = input.displayName;
      }
      if (input.avatarUrl !== undefined) {
        patch.avatarUrl = input.avatarUrl;
      }

      if (Object.keys(patch).length === 2) {
        throw new ValidationRepositoryError(
          'At least one user field must be provided for update',
          { userId },
        );
      }

      const current = await this.getById(userId, { includeDeleted: true });
      if (!current || current.deletedAt) {
        throw new NotFoundRepositoryError('User not found', { userId });
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('User revision conflict', {
          userId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const conditions = [eq(users.id, userId), isNull(users.deletedAt)];
      if (expectedRevision !== undefined) {
        conditions.push(eq(users.revision, expectedRevision));
      }

      const [row] = await this.db
        .update(users)
        .set(patch)
        .where(and(...conditions))
        .returning();
      return this.requireRow(
        row,
        expectedRevision !== undefined
          ? new ConflictRepositoryError('User revision conflict', {
              userId,
              expectedRevision: expectedRevision.toString(),
            })
          : new NotFoundRepositoryError('User not found', { userId }),
      );
    }, 'Failed to update user');
  }

  async softDelete(
    userId: string,
    options: { expectedRevision?: number | bigint } = {},
  ): Promise<UserRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(options.expectedRevision);
      const current = await this.getById(userId, { includeDeleted: true });
      if (!current) {
        throw new NotFoundRepositoryError('User not found', { userId });
      }

      if (current.deletedAt) {
        return current;
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('User revision conflict', {
          userId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const conditions = [eq(users.id, userId), isNull(users.deletedAt)];
      if (expectedRevision !== undefined) {
        conditions.push(eq(users.revision, expectedRevision));
      }

      const [row] = await this.db
        .update(users)
        .set({
          deletedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${users.revision} + 1`,
        })
        .where(and(...conditions))
        .returning();

      return this.requireRow(
        row,
        expectedRevision !== undefined
          ? new ConflictRepositoryError('User revision conflict', {
              userId,
              expectedRevision: expectedRevision.toString(),
            })
          : new NotFoundRepositoryError('User not found', { userId }),
      );
    }, 'Failed to soft delete user');
  }

  async hardDelete(userId: string): Promise<UserRow> {
    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          const [row] = await transaction
            .delete(users)
            .where(eq(users.id, userId))
            .returning();
          return this.requireRow(
            row,
            new NotFoundRepositoryError('User not found', { userId }),
          );
        }),
      'Failed to permanently delete user',
    );
  }
}
