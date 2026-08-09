import {
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
  type SocialMediaStateReasonCode,
} from '../../modules/social-media/contracts.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialStoryRow } from '../../schema/social-stories.js';

export const SOCIAL_STORY_MEDIA_SCHEMA_VERSION = 1 as const;

export type SocialStoryMediaInput = {
  schemaVersion: typeof SOCIAL_STORY_MEDIA_SCHEMA_VERSION;
  assetId: string;
  expectedStateVersion: number;
};

export const SOCIAL_STORY_MEDIA_ERROR_CODES = [
  'SOCIAL_STORY_MEDIA_NOT_FOUND',
  'SOCIAL_STORY_MEDIA_INVALID_TYPE',
  'SOCIAL_STORY_MEDIA_NOT_APPROVED',
  'SOCIAL_STORY_MEDIA_STALE_STATE',
  'SOCIAL_STORY_MEDIA_ALREADY_ATTACHED',
] as const;
export type SocialStoryMediaErrorCode =
  (typeof SOCIAL_STORY_MEDIA_ERROR_CODES)[number];

export class SocialStoryMediaError extends Error {
  constructor(readonly code: SocialStoryMediaErrorCode) {
    super(code);
    this.name = 'SocialStoryMediaError';
  }
}

export const parseApprovedStoryDescriptor = (
  value: unknown,
): SocialMediaPublicDescriptor | null => {
  const parsed = socialMediaPublicDescriptorSchema.safeParse(value);
  if (!parsed.success || parsed.data.assetType !== 'story_image') return null;
  return parsed.data;
};

export const requireAttachableStoryMedia = async (
  repositories: RepositoryLayer,
  userId: string,
  input: SocialStoryMediaInput,
): Promise<SocialMediaAssetRow> => {
  const asset = await repositories.socialMediaAssets.getOwnedByIdForUpdate(
    userId,
    input.assetId,
  );
  if (!asset) {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_NOT_FOUND');
  }
  if (asset.assetType !== 'story_image') {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_INVALID_TYPE');
  }
  if (asset.stateVersion !== input.expectedStateVersion) {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_STALE_STATE');
  }
  const descriptor = parseApprovedStoryDescriptor(asset.publicDescriptor);
  if (
    asset.state !== 'approved' ||
    !descriptor ||
    descriptor.assetId !== asset.id
  ) {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_NOT_APPROVED');
  }
  if (await repositories.socialStories.getByMediaAssetId(asset.id)) {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_ALREADY_ATTACHED');
  }
  return asset;
};

export const deleteAttachedStoryMedia = async (
  repositories: RepositoryLayer,
  story: SocialStoryRow,
  now: Date,
  reason: Extract<
    SocialMediaStateReasonCode,
    'user_deleted' | 'retention_expired'
  >,
): Promise<void> => {
  const asset = await repositories.socialMediaAssets.getOwnedByIdForUpdate(
    story.userId,
    story.mediaAssetId,
  );
  if (!asset || asset.state === 'deleted') return;
  const deleted = await repositories.socialMediaAssets.transitionOwned({
    assetId: asset.id,
    userId: story.userId,
    expectedState: asset.state,
    expectedStateVersion: asset.stateVersion,
    expectedProcessingToken:
      asset.state === 'processing' ? asset.processingToken : null,
    nextState: 'deleted',
    nextStateReasonCode: reason,
    nextProcessingToken: null,
    nextProcessingLeaseExpiresAt: null,
    nextPublicDescriptor: null,
    nextRetentionUntil: now,
    transitionAt: now,
    timestampField: 'deletedAt',
  });
  if (!deleted) {
    throw new SocialStoryMediaError('SOCIAL_STORY_MEDIA_STALE_STATE');
  }
};
