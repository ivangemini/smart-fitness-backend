import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { LabCleanupRepository } from '../../repositories/lab-cleanup-repository.js';
import {
  createAccountDeletionReceiptService,
  createAuthService,
  createLogoutDeviceService,
  createPasswordResetService,
  type AuthResult,
  type PasswordResetDelivery,
} from '../../services/auth/index.js';
import {
  LabAccountCleanupError,
  LabAccountCleanupService,
} from '../../services/labs/lab-account-cleanup-service.js';
import {
  createSocialMediaCleanupService,
  SocialMediaCleanupError,
} from '../../services/social-media-cleanup/index.js';
import { registerUserRoutes } from '../user/index.js';
import {
  accountDeletionStatusBodySchema,
  changePasswordBodySchema,
  deleteAccountBodySchema,
  forgotPasswordBodySchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from './schemas.js';
import { registerSessionRoutes } from './session-routes.js';

type RequestWithDb = { db: Database };

export type AuthRouteOptions = {
  passwordResetDelivery?: PasswordResetDelivery;
  objectStorageProvider?: PrivateObjectStorageProvider;
  labObjectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
};

const formatAuthResponse = (payload: AuthResult) => ({
  user: {
    id: payload.user.id,
    email: payload.user.email,
    displayName: payload.user.displayName,
    avatarUrl: payload.user.avatarUrl,
    createdAt: payload.user.createdAt,
    updatedAt: payload.user.updatedAt,
  },
  device: {
    id: payload.device.id,
    userId: payload.device.userId,
    deviceName: payload.device.deviceName,
    platform: payload.device.platform,
    appVersion: payload.device.appVersion,
    lastSeenAt: payload.device.lastSeenAt,
  },
  session: {
    id: payload.session.id,
    userId: payload.session.userId,
    deviceId: payload.session.deviceId,
    expiresAt: payload.session.expiresAt,
    revokedAt: payload.session.revokedAt,
  },
  accessToken: payload.accessToken,
  refreshToken: payload.refreshToken,
  tokenType: 'Bearer' as const,
});

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

export const registerAuthRoutes = (
  app: FastifyInstance,
  options: AuthRouteOptions = {},
): void => {
  const createResetService = (server: unknown) =>
    createPasswordResetService(
      getDb(server),
      options.passwordResetDelivery
        ? { delivery: options.passwordResetDelivery }
        : {},
    );

  const createAccountCleanup = (db: Database) => {
    const socialCleanup = createSocialMediaCleanupService(
      db,
      options.objectStorageProvider,
      options.mediaDeliveryProvider,
    );
    const labCleanup = new LabAccountCleanupService(
      new LabCleanupRepository(db),
      options.labObjectStorageProvider,
    );

    return async (userId: string): Promise<void> => {
      try {
        await socialCleanup.prepareAccountDeletion(userId);
      } catch (error) {
        if (error instanceof SocialMediaCleanupError) {
          throw new AppError(
            error.code === 'SOCIAL_MEDIA_CLEANUP_STALE_STATE' ? 409 : 503,
            error.code,
            'Managed media cleanup blocked account deletion',
          );
        }
        throw error;
      }

      try {
        await labCleanup.prepareAccountDeletion(userId);
      } catch (error) {
        if (error instanceof LabAccountCleanupError) {
          throw new AppError(
            503,
            error.code,
            'Private Labs cleanup blocked account deletion',
          );
        }
        throw error;
      }
    };
  };

  app.post('/v1/auth/register', async (request) => {
    const body = registerBodySchema.parse(request.body);
    const auth = createAuthService(getDb(request.server));
    return formatAuthResponse(
      await auth.register({
        email: body.email,
        password: body.password,
        deviceName: body.deviceName,
        platform: body.platform,
        appVersion: body.appVersion,
        displayName: body.displayName ?? null,
        avatarUrl: body.avatarUrl ?? null,
      }),
    );
  });

  app.post('/v1/auth/login', async (request) => {
    const body = loginBodySchema.parse(request.body);
    const auth = createAuthService(getDb(request.server));
    return formatAuthResponse(await auth.login(body));
  });

  app.post('/v1/auth/refresh', async (request) => {
    const body = refreshBodySchema.parse(request.body);
    const auth = createAuthService(getDb(request.server));
    return formatAuthResponse(await auth.refresh(body));
  });

  app.post('/v1/auth/forgot-password', async (request) => {
    const body = forgotPasswordBodySchema.parse(request.body);
    await createResetService(request.server).requestReset(body);
    return { accepted: true };
  });

  app.post('/v1/auth/reset-password', async (request) => {
    const body = resetPasswordBodySchema.parse(request.body);
    await createResetService(request.server).resetPassword(body);
    return { success: true, requiresReauthentication: true };
  });

  app.post('/v1/auth/logout', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    await createLogoutDeviceService(getDb(request.server)).logout({
      userId: request.auth.user.id,
      deviceId: request.auth.device.id,
      sessionId: request.auth.session.id,
    });
    return { success: true };
  });

  app.post(
    '/v1/auth/change-password',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const body = changePasswordBodySchema.parse(request.body);
      const auth = createAuthService(getDb(request.server));
      await auth.changePassword({
        userId: request.auth.user.id,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      });
      return { success: true, requiresReauthentication: true };
    },
  );

  app.delete(
    '/v1/auth/account',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const body = deleteAccountBodySchema.parse(request.body);
      const db = getDb(request.server);
      const prepareAccountDeletion = createAccountCleanup(db);

      if (body.requestId && body.statusSecret) {
        const deletion = await createAccountDeletionReceiptService(db, {
          prepareAccountDeletion,
        }).deleteAccount({
          userId: request.auth.user.id,
          password: body.password,
          requestId: body.requestId,
          statusSecret: body.statusSecret,
        });
        return { success: true, deletion };
      }

      const auth = createAuthService(db, undefined, {
        beforeDeleteAccount: prepareAccountDeletion,
      });
      await auth.deleteAccount({
        userId: request.auth.user.id,
        password: body.password,
      });
      return { success: true };
    },
  );

  app.post('/v1/auth/account-deletion/status', async (request) => {
    const body = accountDeletionStatusBodySchema.parse(request.body);
    const deletion = await createAccountDeletionReceiptService(
      getDb(request.server),
    ).getStatus(body);
    return { deletion };
  });

  app.get('/v1/auth/me', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    return {
      user: {
        id: request.auth.user.id,
        email: request.auth.user.email,
        displayName: request.auth.user.displayName,
        avatarUrl: request.auth.user.avatarUrl,
        createdAt: request.auth.user.createdAt,
        updatedAt: request.auth.user.updatedAt,
      },
      device: {
        id: request.auth.device.id,
        userId: request.auth.device.userId,
        deviceName: request.auth.device.deviceName,
        platform: request.auth.device.platform,
        appVersion: request.auth.device.appVersion,
        lastSeenAt: request.auth.device.lastSeenAt,
      },
      session: {
        id: request.auth.session.id,
        userId: request.auth.session.userId,
        deviceId: request.auth.device.id,
        expiresAt: request.auth.session.expiresAt,
        revokedAt: request.auth.session.revokedAt,
      },
    };
  });

  registerSessionRoutes(app);
  registerUserRoutes(app);
};
