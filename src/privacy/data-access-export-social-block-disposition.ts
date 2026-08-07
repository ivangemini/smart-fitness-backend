export const SOCIAL_BLOCK_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_BLOCK_COUNTERPART_DECISION_ID =
  'outgoing_block_counterpart_identity_omitted' as const;

export const SOCIAL_BLOCK_REMAINING_BLOCKERS = [
  'deterministic_bounds_and_snapshot_semantics',
] as const;

export type SocialBlockDisposition = {
  schemaVersion: typeof SOCIAL_BLOCK_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_BLOCK_COUNTERPART_DECISION_ID;
  table: 'social_blocks';
  rowSelection: 'owner_is_actor_only';
  outgoingBlockDisclosure: 'candidate_owner_authored_activity';
  incomingBlockDisclosure: 'permanently_excluded';
  counterpartRepresentation: 'omit';
  counterpartLifecycleSemantics: 'no_export_effect';
  allowedDataClasses: readonly ['outgoing_block_created_at'];
  excludedDataClasses: readonly [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_block_relationship',
    'counterpart_identity',
    'counterpart_private_profile_fields',
  ];
  remainingBlockers: typeof SOCIAL_BLOCK_REMAINING_BLOCKERS;
  sourceImplementationAllowed: false;
};

export const SOCIAL_BLOCK_DISPOSITION: SocialBlockDisposition = {
  schemaVersion: SOCIAL_BLOCK_DISPOSITION_SCHEMA_VERSION,
  decisionId: SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
  table: 'social_blocks',
  rowSelection: 'owner_is_actor_only',
  outgoingBlockDisclosure: 'candidate_owner_authored_activity',
  incomingBlockDisclosure: 'permanently_excluded',
  counterpartRepresentation: 'omit',
  counterpartLifecycleSemantics: 'no_export_effect',
  allowedDataClasses: ['outgoing_block_created_at'],
  excludedDataClasses: [
    'internal_primary_key',
    'account_ownership_ids',
    'incoming_block_relationship',
    'counterpart_identity',
    'counterpart_private_profile_fields',
  ],
  remainingBlockers: SOCIAL_BLOCK_REMAINING_BLOCKERS,
  sourceImplementationAllowed: false,
};
