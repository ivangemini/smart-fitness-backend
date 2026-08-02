import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { createSocialMediaAppealSchema } from '../../modules/social-media/appeal-contracts.js';
import type { SocialMediaImageValidator } from '../../modules/social-media/image-validator.js';
import {
  completeSocialMediaUploadSchema,
  createSocialMediaUploadSchema,
  deleteSocialMediaAssetSchema,
  socialMediaAssetParamsSchema,
} from '../../modules/social-media/upload-contracts.js';
import { requireAuth } from '../../plugins/auth.js';
import { SocialMediaUploadRepository } from '../../repositories/social-media-upload-repository.js';
import {
  createSocialMediaAppealService,
  SocialMediaAppealServiceError,
} from '../../services/social-media-appeal/index.js';
import {
  createSocialMediaUploadService,
  SocialMediaUploadServiceError,
  toSocialMediaOwnerAssetDto,
} from '../../services/social-media-upload/index.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };

export type SocialMediaRouteOptions = {
  uploadsEnabled: boolean;
  objectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  imageValidator?: SocialMediaImageValidator;
};

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowMediaUploadError = (error: unknown): never => {
  if (error instanceof SocialMediaUploadServiceError) {
    switch (error.code) {
      case 'SOCIAL_MEDIA_UPLOADS_UNAVAILABLE':
      case 'SOCIAL_MEDIA_UPLOAD_STORAGE_UNAVAILABLE':
        throw new AppError(
          503,
          error.code,
          'Managed media upload is unavailable',
        );
      case 'SOCIAL_MEDIA_ASSET_NOT_FOUND':
        throw new AppError(
          404,
          error.code,
          'Managed media asset was not found',
        );
      case 'SOCIAL_MEDIA_UPLOAD_EXPIRED':
        throw new AppError(410, error.code, 'Managed media upload expired');
      case 'SOCIAL_MEDIA_UPLOAD_VALIDATION_FAILED':
        throw new AppError(422, error.code, 'Uploaded image was rejected', {
          validationCode: error.validationCode ?? 'decode_failed',
        });
      case 'SOCIAL_MEDIA_UPLOAD_IDEMPOTENCY_KEY_REUSE':
      case 'SOCIAL_MEDIA_UPLOAD_FINALIZED':
      case 'SOCIAL_MEDIA_UPLOAD_OBJECT_MISSING':
      case 'SOCIAL_MEDIA_UPLOAD_OBJECT_MISMATCH':
      case 'SOCIAL_MEDIA_UPLOAD_STALE_STATE':
        throw new AppError(409, error.code, 'Managed media upload conflict');
    }
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

const rethrowMediaAppealError = (error: unknown): never => {
  if (error instanceof SocialMediaAppealServiceError) {
    switch (error.code) {
      case 'SOCIAL_MEDIA_ASSET_NOT_FOUND':
        throw new AppError(
          404,
          error.code,
          'Managed media asset was not found',
        );
      case 'SOCIAL_MEDIA_APPEAL_EXPIRED':
        throw new AppError(
          410,
          error.code,
          'Managed media appeal window expired',
        );
      case 'SOCIAL_MEDIA_APPEAL_ALREADY_EXISTS':
      case 'SOCIAL_MEDIA_APPEAL_CONFLICT':
      case 'SOCIAL_MEDIA_APPEAL_IDEMPOTENCY_KEY_REUSE':
      case 'SOCIAL_MEDIA_APPEAL_NOT_ELIGIBLE':
        throw new AppError(409, error.code, 'Managed media appeal conflict');
    }
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialMediaRoutes = (
  app: FastifyInstance,
  options: SocialMediaRouteOptions,
): void => {
  const getUploadService = (request: FastifyRequest) => {
    if (!options.objectStorageProvider || !options.imageValidator) {
      throw new AppError(
        503,
        'SOCIAL_MEDIA_UPLOADS_UNAVAILABLE',
        'Managed media upload is unavailable',
      );
    }
    return createSocialMediaUploadService(
      getDb(request.server),
      options.objectStorageProvider,
      options.imageValidator,
      options.uploadsEnabled,
      options.mediaDeliveryProvider,
    );
  };
  const getAppealService = (request: FastifyRequest) =>
    createSocialMediaAppealService(getDb(request.server));

  app.post(
    '/v1/social/media/uploads',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('media_upload_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = createSocialMediaUploadSchema.parse(request.body);
      try {
        return await getUploadService(request).createPrivateUpload(
          userId,
          body,
        );
      } catch (error) {
        return rethrowMediaUploadError(error);
      }
    },
  );

  app.post(
    '/v1/social/media/assets/:assetId/complete',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('media_upload_complete'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialMediaAssetParamsSchema.parse(request.params);
      const body = completeSocialMediaUploadSchema.parse(request.body);
      try {
        const asset = await getUploadService(request).completePrivateUpload(
          userId,
          params.assetId,
          body,
        );
        return { asset };
      } catch (error) {
        return rethrowMediaUploadError(error);
      }
    },
  );

  app.get(
    '/v1/social/media/assets/:assetId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialMediaAssetParamsSchema.parse(request.params);
      try {
        const row = await new SocialMediaUploadRepository(
          getDb(request.server),
        ).getOwnedById(userId, params.assetId);
        if (!row) {
          throw new SocialMediaUploadServiceError(
            'SOCIAL_MEDIA_ASSET_NOT_FOUND',
            'Social media asset was not found',
          );
        }
        return { asset: toSocialMediaOwnerAssetDto(row) };
      } catch (error) {
        return rethrowMediaUploadError(error);
      }
    },
  );

  app.get(
    '/v1/social/media/assets/:assetId/appeal',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialMediaAssetParamsSchema.parse(request.params);
      try {
        const appeal = await getAppealService(request).getOwned(
          userId,
          params.assetId,
        );
        return { appeal };
      } catch (error) {
        return rethrowMediaAppealError(error);
      }
    },
  );

  app.post(
    '/v1/social/media/assets/:assetId/appeal',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('media_appeal_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialMediaAssetParamsSchema.parse(request.params);
      const body = createSocialMediaAppealSchema.parse(request.body);
      try {
        const appeal = await getAppealService(request).createOwned(
          userId,
          params.assetId,
          body,
        );
        return { appeal };
      } catch (error) {
        return rethrowMediaAppealError(error);
      }
    },
  );

  app.delete(
    '/v1/social/media/assets/:assetId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialMediaAssetParamsSchema.parse(request.params);
      const body = deleteSocialMediaAssetSchema.parse(request.body);
      try {
        const asset = await getUploadService(request).deleteOwnedAsset(
          userId,
          params.assetId,
          body,
        );
        return { asset };
      } catch (error) {
        return rethrowMediaUploadError(error);
      }
    },
  );
};
