export const SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION = 2 as const;
export const SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID =
  'incoming_follow_relationships_permanently_excluded' as const;
export const SOCIAL_FOLLOW_COUNTERPART_DECISION_ID =
  'outgoing_follow_counterpart_identity_omitted' as const;

export const SOCIAL_FOLLOW_REMAINING_BLOCKERS = [
  'deterministic_bounds_and_snapshot_semantics',
] as const;

export type SocialFollowDisposition = {
  schemaVersion: typeof SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID;
  counterpartDecisionId: typeof SOCIAL_FOLLOW_COUNTERPART_DECISION_ID;
  table: 'social_follows';
  rowSelection: 'owner_is_actor_only';
  outgoingRelationshipDisclosure: 'candidate_owner_authored_activity';
  incomingRelationshipDisclosure: 'permanently_excluded';
  counterpartRepresentation: 'omit';
  counterpartLifecycleSemantics: 'no_export_effect';
  allowedDataClasses: readonly ['relationship_direction', 'created_at'];
  excludedDataClasses: readonly [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_relationship',
    'counterpart_identity',
    'counterpart_private_profile_fields',
  ];
  remainingBlockers: typeof SOCIAL_FOLLOW_REMAINING_BLOCKERS;
  sourceImplementationAllowed: false;
};

export const SOCIAL_FOLLOW_DISPOSITION: SocialFollowDisposition = {
  schemaVersion: SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION,
  decisionId: SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID,
  counterpartDecisionId: SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
  table: 'social_follows',
  rowSelection: 'owner_is_actor_only',
  outgoingRelationshipDisclosure: 'candidate_owner_authored_activity',
  incomingRelationshipDisclosure: 'permanently_excluded',
  counterpartRepresentation: 'omit',
  counterpartLifecycleSemantics: 'no_export_effect',
  allowedDataClasses: ['relationship_direction', 'created_at'],
  excludedDataClasses: [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_relationship',
    'counterpart_identity',
    'counterpart_private_profile_fields',
  ],
  remainingBlockers: SOCIAL_FOLLOW_REMAINING_BLOCKERS,
  sourceImplementationAllowed: false,
};
