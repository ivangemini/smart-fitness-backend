import type {
  SocialGraphListRow,
  SocialRelationshipState,
} from '../../repositories/social-graph-repository.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';

export const SOCIAL_RELATIONSHIP_DTO_SCHEMA_VERSION = 1 as const;
export const SOCIAL_PROFILE_LIST_DTO_SCHEMA_VERSION = 1 as const;

export type SocialRelationshipDto = {
  schemaVersion: typeof SOCIAL_RELATIONSHIP_DTO_SCHEMA_VERSION;
  following: boolean;
  followedBy: boolean;
  outgoingRequest: boolean;
  incomingRequest: boolean;
  blockedByViewer: boolean;
  blocksViewer: boolean;
};

export type SocialProfileViewDto = {
  profile: SocialProfileDto;
  relationship: SocialRelationshipDto;
};

export type SocialProfileListItemDto = {
  profile: SocialProfileDto;
  createdAt: string;
};

export type SocialProfileListPageDto = {
  schemaVersion: typeof SOCIAL_PROFILE_LIST_DTO_SCHEMA_VERSION;
  items: SocialProfileListItemDto[];
  nextCursor: string | null;
};

export type SocialGraphServiceErrorCode =
  | 'SOCIAL_FOLLOW_REQUEST_NOT_FOUND'
  | 'SOCIAL_PROFILE_BLOCKED_BY_VIEWER'
  | 'SOCIAL_PROFILE_NOT_FOUND'
  | 'SOCIAL_PROFILE_PRIVATE'
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_RELATION_BLOCKED'
  | 'SOCIAL_RELATION_LIST_INVALID_CURSOR'
  | 'SOCIAL_SELF_RELATION';

export class SocialGraphServiceError extends Error {
  constructor(readonly code: SocialGraphServiceErrorCode) {
    super(code);
    this.name = 'SocialGraphServiceError';
  }
}

export const toSocialRelationshipDto = (
  relationship: SocialRelationshipState,
): SocialRelationshipDto => ({
  schemaVersion: SOCIAL_RELATIONSHIP_DTO_SCHEMA_VERSION,
  ...relationship,
});

export const toSocialProfileListItemDto = (
  row: SocialGraphListRow,
): SocialProfileListItemDto => ({
  profile: toSocialProfileDto(row.profile),
  createdAt: row.edgeCreatedAt.toISOString(),
});

export const assertSocialTargetIsNotSelf = (
  viewerUserId: string,
  targetUserId: string,
): void => {
  if (viewerUserId === targetUserId) {
    throw new SocialGraphServiceError('SOCIAL_SELF_RELATION');
  }
};

export const assertSocialProfileViewIsNotBlocked = (
  relationship: SocialRelationshipState,
): void => {
  if (relationship.blockedByViewer) {
    throw new SocialGraphServiceError('SOCIAL_PROFILE_BLOCKED_BY_VIEWER');
  }
  if (relationship.blocksViewer) {
    throw new SocialGraphServiceError('SOCIAL_RELATION_BLOCKED');
  }
};

export const assertSocialRelationshipIsNotBlocked = (
  relationship: SocialRelationshipState,
): void => {
  if (relationship.blockedByViewer || relationship.blocksViewer) {
    throw new SocialGraphServiceError('SOCIAL_RELATION_BLOCKED');
  }
};
