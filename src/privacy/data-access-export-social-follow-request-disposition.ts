export const SOCIAL_FOLLOW_REQUEST_DISPOSITION_SCHEMA_VERSION = 3 as const;
export const SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID =
  'incoming_follow_requests_permanently_excluded' as const;
export const SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID =
  'resolved_follow_request_history_not_synthesized' as const;
export const SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID =
  'outgoing_follow_request_counterpart_identity_omitted' as const;

export const SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS = [
  'deterministic_bounds_and_snapshot_semantics',
] as const;

export type SocialFollowRequestDisposition = {
  schemaVersion: typeof SOCIAL_FOLLOW_REQUEST_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID;
  historyDecisionId: typeof SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID;
  counterpartDecisionId: typeof SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID;
  table: 'social_follow_requests';
  rowSelection: 'owner_is_actor_only';
  outgoingRequestDisclosure: 'candidate_owner_authored_activity';
  incomingRequestDisclosure: 'permanently_excluded';
  historySemantics: 'current_pending_rows_only';
  resolvedRequestHistory: 'not_synthesized';
  counterpartRepresentation: 'omit';
  counterpartLifecycleSemantics: 'no_export_effect';
  allowedDataClasses: readonly [
    'relationship_direction',
    'created_at',
    'updated_at',
  ];
  excludedDataClasses: readonly [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_request',
    'resolved_or_removed_request_history',
    'counterpart_identity',
    'counterpart_private_profile_fields',
  ];
  remainingBlockers: typeof SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS;
  sourceImplementationAllowed: false;
};

export const SOCIAL_FOLLOW_REQUEST_DISPOSITION: SocialFollowRequestDisposition =
  {
    schemaVersion: SOCIAL_FOLLOW_REQUEST_DISPOSITION_SCHEMA_VERSION,
    decisionId: SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID,
    historyDecisionId: SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID,
    counterpartDecisionId: SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
    table: 'social_follow_requests',
    rowSelection: 'owner_is_actor_only',
    outgoingRequestDisclosure: 'candidate_owner_authored_activity',
    incomingRequestDisclosure: 'permanently_excluded',
    historySemantics: 'current_pending_rows_only',
    resolvedRequestHistory: 'not_synthesized',
    counterpartRepresentation: 'omit',
    counterpartLifecycleSemantics: 'no_export_effect',
    allowedDataClasses: ['relationship_direction', 'created_at', 'updated_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_ids',
      'incoming_request',
      'resolved_or_removed_request_history',
      'counterpart_identity',
      'counterpart_private_profile_fields',
    ],
    remainingBlockers: SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS,
    sourceImplementationAllowed: false,
  };
