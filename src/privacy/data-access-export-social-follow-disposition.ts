export const SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID =
  'incoming_follow_relationships_permanently_excluded' as const;

export const SOCIAL_FOLLOW_REMAINING_BLOCKERS = [
  'counterpart_identity_representation',
  'deterministic_bounds_and_snapshot_semantics',
] as const;

export type SocialFollowDisposition = {
  schemaVersion: typeof SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID;
  table: 'social_follows';
  rowSelection: 'owner_is_actor_only';
  outgoingRelationshipDisclosure: 'candidate_owner_authored_activity';
  incomingRelationshipDisclosure: 'permanently_excluded';
  allowedDataClasses: readonly ['relationship_direction', 'created_at'];
  excludedDataClasses: readonly [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_relationship',
    'counterpart_private_profile_fields',
  ];
  remainingBlockers: typeof SOCIAL_FOLLOW_REMAINING_BLOCKERS;
  sourceImplementationAllowed: false;
};

export const SOCIAL_FOLLOW_DISPOSITION: SocialFollowDisposition = {
  schemaVersion: SOCIAL_FOLLOW_DISPOSITION_SCHEMA_VERSION,
  decisionId: SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID,
  table: 'social_follows',
  rowSelection: 'owner_is_actor_only',
  outgoingRelationshipDisclosure: 'candidate_owner_authored_activity',
  incomingRelationshipDisclosure: 'permanently_excluded',
  allowedDataClasses: ['relationship_direction', 'created_at'],
  excludedDataClasses: [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_relationship',
    'counterpart_private_profile_fields',
  ],
  remainingBlockers: SOCIAL_FOLLOW_REMAINING_BLOCKERS,
  sourceImplementationAllowed: false,
};
