export const SOCIAL_FOLLOW_REQUEST_DISPOSITION_SCHEMA_VERSION = 2 as const;
export const SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID =
  'incoming_follow_requests_permanently_excluded' as const;
export const SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID =
  'resolved_follow_request_history_not_synthesized' as const;

export const SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS = [
  'counterpart_identity_representation',
  'deterministic_bounds_and_snapshot_semantics',
] as const;

export type SocialFollowRequestDisposition = {
  schemaVersion: typeof SOCIAL_FOLLOW_REQUEST_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID;
  historyDecisionId: typeof SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID;
  table: 'social_follow_requests';
  rowSelection: 'owner_is_actor_only';
  outgoingRequestDisclosure: 'candidate_owner_authored_activity';
  incomingRequestDisclosure: 'permanently_excluded';
  historySemantics: 'current_pending_rows_only';
  resolvedRequestHistory: 'not_synthesized';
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
    table: 'social_follow_requests',
    rowSelection: 'owner_is_actor_only',
    outgoingRequestDisclosure: 'candidate_owner_authored_activity',
    incomingRequestDisclosure: 'permanently_excluded',
    historySemantics: 'current_pending_rows_only',
    resolvedRequestHistory: 'not_synthesized',
    allowedDataClasses: ['relationship_direction', 'created_at', 'updated_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_ids',
      'incoming_request',
      'resolved_or_removed_request_history',
      'counterpart_private_profile_fields',
    ],
    remainingBlockers: SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS,
    sourceImplementationAllowed: false,
  };
