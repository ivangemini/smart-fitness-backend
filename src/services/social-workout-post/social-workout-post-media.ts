import {
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
} from '../../modules/social-media/contracts.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialWorkoutPostRow } from '../../schema/social-workout-posts.js';

export const SOCIAL_WORKOUT_POST_MEDIA_SCHEMA_VERSION = 1 as const;

export type SocialWorkoutPostMediaInput = {
  schemaVersion: typeof SOCIAL_WORKOUT_POST_MEDIA_SCHEMA_VERSION;
  assetId: string;
  expectedStateVersion: number;
};

export const SOCIAL_WORKOUT_POST_MEDIA_ERROR_CODES = [
  'SOCIAL_WORKOUT_POST_MEDIA_NOT_FOUND',
  'SOCIAL_WORKOUT_POST_MEDIA_INVALID_TYPE',
  'SOCIAL_WORKOUT_POST_MEDIA_NOT_APPROVED',
  'SOCIAL_WORKOUT_POST_MEDIA_STALE_STATE',
  'SOCIAL_WORKOUT_POST_MEDIA_ALREADY_ATTACHED',
] as const;
export type SocialWorkoutPostMediaErrorCode =
  (typeof SOCIAL_WORKOUT_POST_MEDIA_ERROR_CODES)[number];

export class SocialWorkoutPostMediaError extends Error {
  constructor(readonly code: SocialWorkoutPostMediaErrorCode) {
    super(code);
    this.name = 'SocialWorkoutPostMediaError';
  }
}

const parseApprovedDescriptor = (
  asset: SocialMediaAssetRow,
): SocialMediaPublicDescriptor | null => {
  if (
    asset.assetType !== 'workout_post_image' ||
    asset.state !== 'approved' ||
    !asset.publicDescriptor
  ) {
    return null;
  }
  const parsed = socialMediaPublicDescriptorSchema.safeParse(
    asset.publicDescriptor,
  );
  if (
    !parsed.success ||
    parsed.data.assetId !== asset.id ||
    parsed.data.assetType !== 'workout_post_image'
  ) {
    return null;
  }
  return parsed.data;
};

export const requireAttachableWorkoutPostMedia = async (
  repositories: RepositoryLayer,
  userId: string,
  input: SocialWorkoutPostMediaInput,
): Promise<SocialMediaAssetRow> => {
  const asset = await repositories.socialMediaAssets.getOwnedByIdForUpdate(
    userId,
    input.assetId,
  );
  if (!asset) {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_NOT_FOUND',
    );
  }
  if (asset.assetType !== 'workout_post_image') {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_INVALID_TYPE',
    );
  }
  if (asset.stateVersion !== input.expectedStateVersion) {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_STALE_STATE',
    );
  }
  if (!parseApprovedDescriptor(asset)) {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_NOT_APPROVED',
    );
  }
  const attached = await repositories.socialWorkoutPosts.getByMediaAssetId(
    asset.id,
  );
  if (attached) {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_ALREADY_ATTACHED',
    );
  }
  return asset;
};

export const loadApprovedWorkoutPostMedia = async (
  repositories: RepositoryLayer,
  posts: SocialWorkoutPostRow[],
): Promise<Map<string, SocialMediaPublicDescriptor>> => {
  const assetIds = posts.flatMap((post) =>
    post.mediaAssetId ? [post.mediaAssetId] : [],
  );
  const rows =
    await repositories.socialMediaAssets.listApprovedWorkoutPostDescriptors(
      assetIds,
    );
  const descriptors = new Map<string, SocialMediaPublicDescriptor>();
  for (const row of rows) {
    const parsed = socialMediaPublicDescriptorSchema.safeParse(
      row.publicDescriptor,
    );
    if (
      parsed.success &&
      parsed.data.assetId === row.id &&
      parsed.data.assetType === 'workout_post_image'
    ) {
      descriptors.set(row.id, parsed.data);
    }
  }
  return descriptors;
};

export const deleteAttachedWorkoutPostMedia = async (
  repositories: RepositoryLayer,
  post: SocialWorkoutPostRow,
  now: Date,
): Promise<void> => {
  if (!post.mediaAssetId) return;
  const asset = await repositories.socialMediaAssets.getOwnedByIdForUpdate(
    post.userId,
    post.mediaAssetId,
  );
  if (!asset || asset.state === 'deleted') return;
  const deleted = await repositories.socialMediaAssets.transitionOwned({
    assetId: asset.id,
    userId: post.userId,
    expectedState: asset.state,
    expectedStateVersion: asset.stateVersion,
    expectedProcessingToken:
      asset.state === 'processing' ? asset.processingToken : null,
    nextState: 'deleted',
    nextStateReasonCode: 'user_deleted',
    nextProcessingToken: null,
    nextProcessingLeaseExpiresAt: null,
    nextPublicDescriptor: null,
    nextRetentionUntil: now,
    transitionAt: now,
    timestampField: 'deletedAt',
  });
  if (!deleted) {
    throw new SocialWorkoutPostMediaError(
      'SOCIAL_WORKOUT_POST_MEDIA_STALE_STATE',
    );
  }
};

export const deleteOwnedWorkoutPost = async (
  repositories: RepositoryLayer,
  userId: string,
  postId: string,
): Promise<boolean> =>
  repositories.runInTransaction(async (transaction) => {
    const post = await transaction.socialWorkoutPosts.getOwnedById(
      postId,
      userId,
    );
    if (!post) return false;
    await deleteAttachedWorkoutPostMedia(transaction, post, new Date());
    return transaction.socialWorkoutPosts.softDeleteOwned(postId, userId);
  });

export const getPostMediaDescriptor = (
  post: SocialWorkoutPostRow,
  descriptors: ReadonlyMap<string, SocialMediaPublicDescriptor>,
): SocialMediaPublicDescriptor | null =>
  post.mediaAssetId ? (descriptors.get(post.mediaAssetId) ?? null) : null;
