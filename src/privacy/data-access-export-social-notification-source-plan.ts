import {
  SOCIAL_NOTIFICATION_DECISION_ID,
  SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
} from './data-access-export-social-notification-disposition.js';

export const SOCIAL_NOTIFICATION_SOURCE_PLAN_SCHEMA_VERSION = 2 as const;
export const SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID =
  'notification_bounded_repeatable_read_source_plan' as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS = 5_000 as const;

export const SOCIAL_NOTIFICATION_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;

export type SocialNotificationSourcePlan = {
  schemaVersion: typeof SOCIAL_NOTIFICATION_SOURCE_PLAN_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID;
  representationDecisionId: typeof SOCIAL_NOTIFICATION_DECISION_ID;
  disclosureDecisionId: typeof SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID;
  table: 'social_notifications';
  ownerRequirement: 'active_authenticated_owner';
  rowSelection: 'owner_is_subject_only';
  transactionAccessMode: 'read_only';
  transactionIsolationLevel: 'repeatable_read';
  ordering: typeof SOCIAL_NOTIFICATION_SOURCE_ORDER;
  internalTieBreakFieldExported: false;
  maxRows: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS;
  overflowBehavior: 'fail_closed';
  paginationBehavior: 'no_silent_truncation';
  typeValidation: 'closed_registered_set';
  targetShapeValidation: 'closed_type_specific_shape';
  selfActorValidation: 'reject';
  receivedActivityDisclosure: 'permanently_excluded';
  planStatus: 'retained_non_implementable_specification';
  sourceImplementationAllowed: false;
};

export const SOCIAL_NOTIFICATION_SOURCE_PLAN: SocialNotificationSourcePlan = {
  schemaVersion: SOCIAL_NOTIFICATION_SOURCE_PLAN_SCHEMA_VERSION,
  decisionId: SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID,
  representationDecisionId: SOCIAL_NOTIFICATION_DECISION_ID,
  disclosureDecisionId: SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
  table: 'social_notifications',
  ownerRequirement: 'active_authenticated_owner',
  rowSelection: 'owner_is_subject_only',
  transactionAccessMode: 'read_only',
  transactionIsolationLevel: 'repeatable_read',
  ordering: SOCIAL_NOTIFICATION_SOURCE_ORDER,
  internalTieBreakFieldExported: false,
  maxRows: DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS,
  overflowBehavior: 'fail_closed',
  paginationBehavior: 'no_silent_truncation',
  typeValidation: 'closed_registered_set',
  targetShapeValidation: 'closed_type_specific_shape',
  selfActorValidation: 'reject',
  receivedActivityDisclosure: 'permanently_excluded',
  planStatus: 'retained_non_implementable_specification',
  sourceImplementationAllowed: false,
};
