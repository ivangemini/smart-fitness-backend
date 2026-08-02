import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { hashToken } from '../../lib/jwt.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { normalizeEmail } from '../../repositories/auth.js';
import { passwordResetTokens } from '../../schema/password-reset-tokens.js';
import { sessions } from '../../schema/sessions.js';
import { users } from '../../schema/users.js';
import {
  disabledPasswordResetDelivery,
  type PasswordResetDelivery,
} from './password-reset-delivery.js';

const DEFAULT_TOKEN_TTL_SECONDS = 30 * 60;
const DEFAULT_REQUEST_COOLDOWN_SECONDS = 60;

export type RequestPasswordResetInput = {
  email: string;
};

export type ResetPasswordInput = {
  token: string;
  newPassword: string;
};

export type PasswordResetServiceOptions = {
  delivery?: PasswordResetDelivery;
  tokenTtlSeconds?: number;
  requestCooldownSeconds?: number;
  now?: () => Date;
};

export type PasswordResetService = {
  requestReset(input: RequestPasswordResetInput): Promise<void>;
  resetPassword(input: ResetPasswordInput): Promise<void>;
};

const invalidTokenError = () =>
  new AppError(
    400,
    'AUTH_PASSWORD_RESET_TOKEN_INVALID',
    'Password reset token is invalid or expired',
  );

export const createPasswordResetService = (
  db: Database,
  options: PasswordResetServiceOptions = {},
): PasswordResetService => {
  const delivery = options.delivery ?? disabledPasswordResetDelivery;
  const tokenTtlSeconds = options.tokenTtlSeconds ?? DEFAULT_TOKEN_TTL_SECONDS;
  const requestCooldownSeconds =
    options.requestCooldownSeconds ?? DEFAULT_REQUEST_COOLDOWN_SECONDS;
  const now = options.now ?? (() => new Date());

  return {
    requestReset: async ({
      email,
    }: RequestPasswordResetInput): Promise<void> => {
      const normalizedEmail = normalizeEmail(email);
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (!user || user.deletedAt || !delivery.enabled) return;

      const requestedAt = now();
      const cooldownStart = new Date(
        requestedAt.getTime() - requestCooldownSeconds * 1000,
      );
      const [recentToken] = await db
        .select({ id: passwordResetTokens.id })
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.userId, user.id),
            isNull(passwordResetTokens.consumedAt),
            gt(passwordResetTokens.expiresAt, requestedAt),
            gt(passwordResetTokens.createdAt, cooldownStart),
          ),
        )
        .orderBy(desc(passwordResetTokens.createdAt))
        .limit(1);

      if (recentToken) return;

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(
        requestedAt.getTime() + tokenTtlSeconds * 1000,
      );
      const [created] = await db
        .insert(passwordResetTokens)
        .values({
          userId: user.id,
          tokenHash: hashToken(token),
          createdAt: requestedAt,
          expiresAt,
        })
        .returning({ id: passwordResetTokens.id });

      if (!created) {
        throw new AppError(
          500,
          'DATABASE_ERROR',
          'Failed to create password reset token',
        );
      }

      try {
        await delivery.send({ email: normalizedEmail, token, expiresAt });
      } catch {
        await db
          .update(passwordResetTokens)
          .set({ consumedAt: now() })
          .where(eq(passwordResetTokens.id, created.id));
      }
    },

    resetPassword: async ({
      token,
      newPassword,
    }: ResetPasswordInput): Promise<void> => {
      const tokenHash = hashToken(token);
      const resetAt = now();
      const newPasswordHash = await hashPassword(newPassword);

      await db.transaction(async (transaction) => {
        const [resetToken] = await transaction
          .select()
          .from(passwordResetTokens)
          .where(eq(passwordResetTokens.tokenHash, tokenHash))
          .limit(1)
          .for('update');

        if (
          !resetToken ||
          resetToken.consumedAt ||
          resetToken.expiresAt.getTime() <= resetAt.getTime()
        ) {
          throw invalidTokenError();
        }

        const [user] = await transaction
          .select()
          .from(users)
          .where(eq(users.id, resetToken.userId))
          .limit(1)
          .for('update');

        if (!user || user.deletedAt) throw invalidTokenError();
        if (await verifyPassword(user.passwordHash, newPassword)) {
          throw new AppError(
            400,
            'AUTH_PASSWORD_UNCHANGED',
            'New password must be different from the current password',
          );
        }

        const [updatedUser] = await transaction
          .update(users)
          .set({
            passwordHash: newPasswordHash,
            updatedAt: resetAt,
            revision: sql`${users.revision} + 1`,
          })
          .where(and(eq(users.id, user.id), isNull(users.deletedAt)))
          .returning({ id: users.id });

        if (!updatedUser) throw invalidTokenError();

        await transaction
          .update(sessions)
          .set({
            revokedAt: resetAt,
            updatedAt: resetAt,
            revision: sql`${sessions.revision} + 1`,
          })
          .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));

        await transaction
          .update(passwordResetTokens)
          .set({ consumedAt: resetAt })
          .where(
            and(
              eq(passwordResetTokens.userId, user.id),
              isNull(passwordResetTokens.consumedAt),
            ),
          );
      });
    },
  };
};
