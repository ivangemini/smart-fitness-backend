export const SOCIAL_POST_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_POST_DELETED_HISTORY_DECISION_ID =
  'deleted_workout_posts_permanently_excluded' as const;

export type SocialPostDisposition = {
  schemaVersion: typeof SOCIAL_POST_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_POST_DELETED_HISTORY_DECISION_ID;
  table: 'social_workout_posts';
  rowSelection: 'own_row_only';
  activePostDisclosure: 'candidate_owner_authored_content';
  deletedPostDisclosure: 'permanently_excluded';
  lifecycleSemantics: 'current_non_deleted_rows_only';
  allowedDataClasses: readonly [
    'strict_workout_snapshot',
    'caption',
    'created_at',
  ];
  excludedDataClasses: readonly [
    'internal_primary_key',
    'account_ownership_id',
    'source_workout_session_id',
    'source_workout_revision',
    'idempotency_key',
    'managed_media_asset_id',
    'deleted_row_internal_state',
    'deleted_post_snapshot',
    'deleted_post_caption',
  ];
  sourceImplementationAllowed: false;
};

export const SOCIAL_POST_DISPOSITION: SocialPostDisposition = {
  schemaVersion: SOCIAL_POST_DISPOSITION_SCHEMA_VERSION,
  decisionId: SOCIAL_POST_DELETED_HISTORY_DECISION_ID,
  table: 'social_workout_posts',
  rowSelection: 'own_row_only',
  activePostDisclosure: 'candidate_owner_authored_content',
  deletedPostDisclosure: 'permanently_excluded',
  lifecycleSemantics: 'current_non_deleted_rows_only',
  allowedDataClasses: ['strict_workout_snapshot', 'caption', 'created_at'],
  excludedDataClasses: [
    'internal_primary_key',
    'account_ownership_id',
    'source_workout_session_id',
    'source_workout_revision',
    'idempotency_key',
    'managed_media_asset_id',
    'deleted_row_internal_state',
    'deleted_post_snapshot',
    'deleted_post_caption',
  ],
  sourceImplementationAllowed: false,
};
