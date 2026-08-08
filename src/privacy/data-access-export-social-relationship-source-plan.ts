import { SOCIAL_FOLLOW_COUNTERPART_DECISION_ID } from './data-access-export-social-follow-disposition.js';
import { SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID } from './data-access-export-social-follow-request-disposition.js';

export const SOCIAL_RELATIONSHIP_SOURCE_PLAN_SCHEMA_VERSION = 1 as const;
export const SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID =
  'outgoing_social_relationships_bounded_repeatable_read_source_plan' as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS = 5_000 as const;
export const SOCIAL_FOLLOW_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;
export const SOCIAL_FOLLOW_REQUEST_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;

export type SocialRelationshipSourcePlan = {
  schemaVersion: typeof SOCIAL_RELATIONSHIP_SOURCE_PLAN_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID;
  followCounterpartDecisionId: typeof SOCIAL_FOLLOW_COUNTERPART_DECISION_ID;
  followRequestCounterpartDecisionId: typeof SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID;
  tables: readonly ['social_follows', 'social_follow_requests'];
  ownerRequirement: 'active_authenticated_owner';
  rowSelection: 'owner_is_actor_only';
  transactionAccessMode: 'read_only';
  transactionIsolationLevel: 'repeatable_read';
  sharedSnapshotAcrossTables: true;
  followOrder: typeof SOCIAL_FOLLOW_SOURCE_ORDER;
  followRequestOrder: typeof SOCIAL_FOLLOW_REQUEST_SOURCE_ORDER;
  internalTieBreakerExported: false;
  maxFollows: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS;
  maxFollowRequests: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS;
  overflowBehavior: 'fail_closed_entire_relationship_source';
  paginationBehavior: 'no_silent_truncation';
  profileJoinRequired: false;
  counterpartRepresentation: 'omit';
  incomingRelationshipDisclosure: 'permanently_excluded';
  incomingRequestDisclosure: 'permanently_excluded';
  followRequestHistorySemantics: 'current_pending_rows_only';
  sourceImplementationAllowed: false;
};

export const SOCIAL_RELATIONSHIP_SOURCE_PLAN: SocialRelationshipSourcePlan = {
  schemaVersion: SOCIAL_RELATIONSHIP_SOURCE_PLAN_SCHEMA_VERSION,
  decisionId: SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID,
  followCounterpartDecisionId: SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
  followRequestCounterpartDecisionId:
    SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
  tables: ['social_follows', 'social_follow_requests'],
  ownerRequirement: 'active_authenticated_owner',
  rowSelection: 'owner_is_actor_only',
  transactionAccessMode: 'read_only',
  transactionIsolationLevel: 'repeatable_read',
  sharedSnapshotAcrossTables: true,
  followOrder: SOCIAL_FOLLOW_SOURCE_ORDER,
  followRequestOrder: SOCIAL_FOLLOW_REQUEST_SOURCE_ORDER,
  internalTieBreakerExported: false,
  maxFollows: DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS,
  maxFollowRequests: DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS,
  overflowBehavior: 'fail_closed_entire_relationship_source',
  paginationBehavior: 'no_silent_truncation',
  profileJoinRequired: false,
  counterpartRepresentation: 'omit',
  incomingRelationshipDisclosure: 'permanently_excluded',
  incomingRequestDisclosure: 'permanently_excluded',
  followRequestHistorySemantics: 'current_pending_rows_only',
  sourceImplementationAllowed: false,
};
