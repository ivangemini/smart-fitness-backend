import {
  SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
} from './data-access-export-social-activity-target-disposition.js';

export const SOCIAL_ACTIVITY_SOURCE_PLAN_SCHEMA_VERSION = 1 as const;
export const SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID =
  'owner_authored_social_activity_bounded_repeatable_read_source_plan' as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS = 5_000 as const;
export const SOCIAL_REACTION_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;
export const SOCIAL_COMMENT_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;

export type SocialActivitySourcePlan = {
  schemaVersion: typeof SOCIAL_ACTIVITY_SOURCE_PLAN_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID;
  targetReferenceDecisionId: typeof SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID;
  targetLifecycleDecisionId: typeof SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID;
  tables: readonly ['social_workout_reactions', 'social_workout_comments'];
  ownerRequirement: 'active_authenticated_owner';
  rowSelection: 'owner_is_actor_only';
  transactionAccessMode: 'read_only';
  transactionIsolationLevel: 'repeatable_read';
  sharedSnapshotAcrossTablesAndEligibility: true;
  reactionOrder: typeof SOCIAL_REACTION_SOURCE_ORDER;
  commentOrder: typeof SOCIAL_COMMENT_SOURCE_ORDER;
  internalTieBreakerExported: false;
  maxReactions: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS;
  maxComments: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS;
  overflowBehavior: 'fail_closed_entire_activity_source';
  paginationBehavior: 'no_silent_truncation';
  eligibilityBoundAppliesAfterReadableTargetPredicate: true;
  targetPostMustBeActive: true;
  targetPostMustNotBeModerationRestricted: true;
  targetAuthorProfileMustExist: true;
  targetAuthorProfileMustNotBeModerationRestricted: true;
  blockedRelationshipBehavior: 'exclude_activity';
  privateTargetBehavior: 'require_current_follow_or_self_author';
  inaccessibleTargetBehavior: 'exclude_activity';
  targetRepresentation: 'omit';
  eligibilityDataExported: false;
  sourceImplementationAllowed: false;
};

export const SOCIAL_ACTIVITY_SOURCE_PLAN: SocialActivitySourcePlan = {
  schemaVersion: SOCIAL_ACTIVITY_SOURCE_PLAN_SCHEMA_VERSION,
  decisionId: SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID,
  targetReferenceDecisionId: SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
  targetLifecycleDecisionId: SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
  tables: ['social_workout_reactions', 'social_workout_comments'],
  ownerRequirement: 'active_authenticated_owner',
  rowSelection: 'owner_is_actor_only',
  transactionAccessMode: 'read_only',
  transactionIsolationLevel: 'repeatable_read',
  sharedSnapshotAcrossTablesAndEligibility: true,
  reactionOrder: SOCIAL_REACTION_SOURCE_ORDER,
  commentOrder: SOCIAL_COMMENT_SOURCE_ORDER,
  internalTieBreakerExported: false,
  maxReactions: DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
  maxComments: DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
  overflowBehavior: 'fail_closed_entire_activity_source',
  paginationBehavior: 'no_silent_truncation',
  eligibilityBoundAppliesAfterReadableTargetPredicate: true,
  targetPostMustBeActive: true,
  targetPostMustNotBeModerationRestricted: true,
  targetAuthorProfileMustExist: true,
  targetAuthorProfileMustNotBeModerationRestricted: true,
  blockedRelationshipBehavior: 'exclude_activity',
  privateTargetBehavior: 'require_current_follow_or_self_author',
  inaccessibleTargetBehavior: 'exclude_activity',
  targetRepresentation: 'omit',
  eligibilityDataExported: false,
  sourceImplementationAllowed: false,
};
