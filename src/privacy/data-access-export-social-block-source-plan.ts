import { SOCIAL_BLOCK_COUNTERPART_DECISION_ID } from './data-access-export-social-block-disposition.js';

export const SOCIAL_BLOCK_SOURCE_PLAN_SCHEMA_VERSION = 1 as const;
export const SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID =
  'outgoing_blocks_bounded_repeatable_read_source_plan' as const;
export const DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS = 5_000 as const;
export const SOCIAL_BLOCK_SOURCE_ORDER = [
  'created_at_asc',
  'internal_id_asc',
] as const;

export type SocialBlockSourcePlan = {
  schemaVersion: typeof SOCIAL_BLOCK_SOURCE_PLAN_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID;
  counterpartDecisionId: typeof SOCIAL_BLOCK_COUNTERPART_DECISION_ID;
  table: 'social_blocks';
  ownerRequirement: 'active_authenticated_owner';
  rowSelection: 'owner_is_actor_only';
  transactionAccessMode: 'read_only';
  transactionIsolationLevel: 'repeatable_read';
  order: typeof SOCIAL_BLOCK_SOURCE_ORDER;
  internalTieBreakerExported: false;
  maxRows: typeof DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS;
  overflowBehavior: 'fail_closed';
  paginationBehavior: 'no_silent_truncation';
  incomingBlockDisclosure: 'permanently_excluded';
  counterpartRepresentation: 'omit';
  sourceImplementationAllowed: false;
};

export const SOCIAL_BLOCK_SOURCE_PLAN: SocialBlockSourcePlan = {
  schemaVersion: SOCIAL_BLOCK_SOURCE_PLAN_SCHEMA_VERSION,
  decisionId: SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID,
  counterpartDecisionId: SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
  table: 'social_blocks',
  ownerRequirement: 'active_authenticated_owner',
  rowSelection: 'owner_is_actor_only',
  transactionAccessMode: 'read_only',
  transactionIsolationLevel: 'repeatable_read',
  order: SOCIAL_BLOCK_SOURCE_ORDER,
  internalTieBreakerExported: false,
  maxRows: DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS,
  overflowBehavior: 'fail_closed',
  paginationBehavior: 'no_silent_truncation',
  incomingBlockDisclosure: 'permanently_excluded',
  counterpartRepresentation: 'omit',
  sourceImplementationAllowed: false,
};
