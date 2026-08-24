export const DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION = 1 as const;

export type DataAccessExportSurfaceId =
  | 'profile_and_account_metadata'
  | 'workouts_programs_and_exercises'
  | 'nutrition_and_meal_data'
  | 'progress_measurements_and_weight'
  | 'limitations_recovery_and_safety_context'
  | 'laboratory_results_and_documents'
  | 'coach_reviews_proposals_and_run_history'
  | 'knowledge_learning_state_and_completion_evidence'
  | 'social_relationships_and_account_activity'
  | 'trainer_collaboration_relationships_and_scope_history'
  | 'managed_media_metadata'
  | 'sync_conflict_and_recovery_metadata'
  | 'provider_and_operational_copies';

export type DataAccessExportDisposition =
  'candidate_export' | 'excluded_secret' | 'not_account_scoped' | 'notice_only';

export type DataAccessExportRowScope =
  'authenticated_user' | 'mixed_policy_review' | 'none';

export type DataAccessExportTablePolicy = {
  table: string;
  inventoryGroupId: string;
  surfaceId: DataAccessExportSurfaceId | null;
  disposition: DataAccessExportDisposition;
  rowScope: DataAccessExportRowScope;
  excludedDataClasses: readonly string[];
};

const tablePolicy = (
  table: string,
  inventoryGroupId: string,
  surfaceId: DataAccessExportSurfaceId | null,
  disposition: DataAccessExportDisposition,
  rowScope: DataAccessExportRowScope,
  excludedDataClasses: readonly string[],
): DataAccessExportTablePolicy => ({
  table,
  inventoryGroupId,
  surfaceId,
  disposition,
  rowScope,
  excludedDataClasses,
});

export const DATA_ACCESS_EXPORT_TABLE_POLICIES: readonly DataAccessExportTablePolicy[] =
  [
    tablePolicy(
      'users',
      'identity_and_authentication',
      'profile_and_account_metadata',
      'candidate_export',
      'authenticated_user',
      ['password_hash', 'internal_primary_key', 'deleted_at_internal_state'],
    ),
    tablePolicy(
      'devices',
      'identity_and_authentication',
      'profile_and_account_metadata',
      'candidate_export',
      'authenticated_user',
      ['internal_device_id', 'last_seen_security_metadata'],
    ),
    tablePolicy(
      'sessions',
      'identity_and_authentication',
      null,
      'excluded_secret',
      'none',
      ['refresh_token_hash', 'session_id', 'device_id', 'revocation_metadata'],
    ),
    tablePolicy(
      'password_reset_tokens',
      'identity_and_authentication',
      null,
      'excluded_secret',
      'none',
      ['password_reset_token_hash', 'security_control_material'],
    ),
    tablePolicy(
      'push_device_registrations',
      'identity_and_authentication',
      null,
      'excluded_secret',
      'none',
      ['security_control_material', 'internal_delivery_metadata'],
    ),
    tablePolicy(
      'push_delivery_outbox',
      'push_delivery_operations',
      null,
      'excluded_secret',
      'none',
      [
        'duplicated_notification_content',
        'internal_delivery_metadata',
        'provider_message_ids',
        'worker_claim_state',
      ],
    ),
    tablePolicy(
      'account_deletion_receipts',
      'account_deletion_confirmation',
      null,
      'excluded_secret',
      'none',
      [
        'status_secret_hash',
        'opaque_request_identity',
        'internal_blocker_state',
      ],
    ),
    tablePolicy(
      'data_access_export_attempt_limits',
      'data_access_export_controls',
      'provider_and_operational_copies',
      'notice_only',
      'authenticated_user',
      [
        'anti_abuse_control_state',
        'internal_rate_limit_keys',
        'account_ownership_id',
      ],
    ),
    tablePolicy(
      'data_access_export_requests',
      'data_access_export_controls',
      'provider_and_operational_copies',
      'notice_only',
      'authenticated_user',
      [
        'internal_request_identity',
        'request_fingerprint',
        'idempotency_key_hash',
        'account_ownership_id',
      ],
    ),
    ...[
      'data_access_export_artifacts',
      'data_access_export_download_grants',
      'data_access_export_cleanup_operations',
    ].map((table) =>
      tablePolicy(
        table,
        'data_access_export_controls',
        'provider_and_operational_copies',
        'notice_only',
        'authenticated_user',
        [
          'private_object_keys',
          'artifact_integrity_hashes',
          'download_grant_token_hashes',
          'cleanup_claim_tokens',
          'internal_lifecycle_state',
          'account_ownership_id',
        ],
      ),
    ),
    tablePolicy(
      'fitness_profiles',
      'private_fitness_and_profile',
      'profile_and_account_metadata',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata'],
    ),
    tablePolicy(
      'user_limitations',
      'private_fitness_and_profile',
      'limitations_recovery_and_safety_context',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata'],
    ),
    tablePolicy(
      'recovery_check_ins',
      'private_fitness_and_profile',
      'limitations_recovery_and_safety_context',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata'],
    ),
    tablePolicy(
      'weight_history',
      'private_fitness_and_profile',
      'progress_measurements_and_weight',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata'],
    ),
    tablePolicy(
      'body_measurements',
      'private_fitness_and_profile',
      'progress_measurements_and_weight',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata'],
    ),
    ...[
      'workout_templates',
      'workout_sessions',
      'workout_session_exercises',
      'workout_sets',
      'training_programs',
      'custom_exercises',
    ].map((table) =>
      tablePolicy(
        table,
        'private_workouts',
        'workouts_programs_and_exercises',
        'candidate_export',
        'authenticated_user',
        ['internal_revision_metadata', 'internal_ownership_ids'],
      ),
    ),
    ...[
      'food_entries',
      'meal_templates',
      'nutrition_targets',
      'nutrition_library_items',
    ].map((table) =>
      tablePolicy(
        table,
        'private_nutrition',
        'nutrition_and_meal_data',
        'candidate_export',
        'authenticated_user',
        ['internal_revision_metadata', 'provider_cache_internals'],
      ),
    ),
    ...[
      'lab_documents',
      'lab_result_drafts',
      'lab_results',
      'lab_interpretation_runs',
    ].map((table) =>
      tablePolicy(
        table,
        'private_laboratory_data',
        'laboratory_results_and_documents',
        'candidate_export',
        'authenticated_user',
        [
          'private_object_keys',
          'processing_job_state',
          'provider_payloads',
          'internal_ownership_ids',
        ],
      ),
    ),
    tablePolicy(
      'lab_processing_jobs',
      'private_laboratory_data',
      'provider_and_operational_copies',
      'notice_only',
      'authenticated_user',
      ['job_claim_state', 'processing_error_internals', 'internal_document_id'],
    ),
    ...['sync_operations', 'conflicts'].map((table) =>
      tablePolicy(
        table,
        'synchronization_control',
        'sync_conflict_and_recovery_metadata',
        'notice_only',
        'authenticated_user',
        [
          'raw_sync_payloads',
          'full_idempotency_keys',
          'internal_revisions',
          'ownership_ids',
          'device_ids',
        ],
      ),
    ),
    ...['coach_runs', 'coach_agent_runs'].map((table) =>
      tablePolicy(
        table,
        'coach_runs',
        'coach_reviews_proposals_and_run_history',
        'candidate_export',
        'authenticated_user',
        [
          'hidden_model_reasoning',
          'raw_provider_payloads',
          'internal_snapshot_hashes',
        ],
      ),
    ),
    tablePolicy(
      'knowledge_learning_states',
      'knowledge_learning_state',
      'knowledge_learning_state_and_completion_evidence',
      'candidate_export',
      'authenticated_user',
      ['internal_revision_metadata', 'account_ownership_id'],
    ),
    ...['trainer_relationships', 'trainer_relationship_events'].map((table) =>
      tablePolicy(
        table,
        'trainer_collaboration_authority',
        'trainer_collaboration_relationships_and_scope_history',
        'candidate_export',
        'authenticated_user',
        [
          'other_participant_private_fields',
          'internal_account_ids',
          'internal_relationship_ids',
        ],
      ),
    ),
    tablePolicy(
      'trainer_comments',
      'trainer_collaboration_authority',
      'trainer_collaboration_relationships_and_scope_history',
      'candidate_export',
      'authenticated_user',
      [
        'other_participant_private_fields',
        'internal_account_ids',
        'internal_relationship_ids',
        'idempotency_key',
      ],
    ),
    tablePolicy(
      'trainer_proposals',
      'trainer_collaboration_authority',
      'trainer_collaboration_relationships_and_scope_history',
      'candidate_export',
      'authenticated_user',
      [
        'other_participant_private_fields',
        'internal_account_ids',
        'internal_relationship_ids',
        'internal_target_ids',
        'idempotency_key',
        'raw_before_and_patch_snapshots',
      ],
    ),
    ...[
      'social_profiles',
      'social_follows',
      'social_follow_requests',
      'social_blocks',
    ].map((table) =>
      tablePolicy(
        table,
        'social_identity_and_graph',
        'social_relationships_and_account_activity',
        'candidate_export',
        'authenticated_user',
        ['other_users_private_fields', 'internal_ownership_ids'],
      ),
    ),
    ...[
      'social_stories',
      'social_story_views',
      'social_story_likes',
      'social_story_reactions',
      'social_story_close_friends',
      'social_story_replies',
      'social_story_highlights',
      'social_story_highlight_items',
      'social_story_push_preferences',
      'social_workout_posts',
      'social_workout_reactions',
      'social_workout_comments',
      'social_notifications',
    ].map((table) =>
      tablePolicy(
        table,
        'social_content_and_engagement',
        'social_relationships_and_account_activity',
        'candidate_export',
        'authenticated_user',
        [
          'other_users_private_fields',
          'internal_delivery_metadata',
          'internal_ownership_ids',
        ],
      ),
    ),
    tablePolicy(
      'social_write_rate_limits',
      'social_content_and_engagement',
      'provider_and_operational_copies',
      'notice_only',
      'authenticated_user',
      ['anti_abuse_control_state', 'internal_rate_limit_keys'],
    ),
    ...[
      'social_reports',
      'social_moderation_actions',
      'social_moderation_restrictions',
      'social_moderation_restriction_actions',
      'social_content_moderation_runs',
    ].map((table) =>
      tablePolicy(
        table,
        'social_safety_and_moderation',
        'provider_and_operational_copies',
        'notice_only',
        'mixed_policy_review',
        [
          'other_users_private_fields',
          'moderation_internals',
          'provider_payloads',
          'security_control_material',
        ],
      ),
    ),
    ...[
      'social_media_appeals',
      'social_media_assets',
      'social_media_cleanup_events',
      'social_media_cleanup_operations',
      'social_media_legal_holds',
      'social_media_review_actions',
      'social_media_review_evidence_exports',
    ].map((table) =>
      tablePolicy(
        table,
        'social_media_governance',
        'managed_media_metadata',
        'notice_only',
        'mixed_policy_review',
        [
          'private_object_keys',
          'moderation_provider_payloads',
          'reviewer_security_metadata',
          'legal_hold_authorization_material',
        ],
      ),
    ),
    ...['exercise_catalog', 'food_catalog', 'food_cache'].map((table) =>
      tablePolicy(
        table,
        'shared_catalogs_and_provider_cache',
        null,
        'not_account_scoped',
        'none',
        [
          'provider_credentials',
          'raw_provider_payloads',
          'shared_catalog_internals',
        ],
      ),
    ),
  ];

export const DATA_ACCESS_EXPORT_SURFACE_IDS = [
  'profile_and_account_metadata',
  'workouts_programs_and_exercises',
  'nutrition_and_meal_data',
  'progress_measurements_and_weight',
  'limitations_recovery_and_safety_context',
  'laboratory_results_and_documents',
  'coach_reviews_proposals_and_run_history',
  'knowledge_learning_state_and_completion_evidence',
  'social_relationships_and_account_activity',
  'trainer_collaboration_relationships_and_scope_history',
  'managed_media_metadata',
  'sync_conflict_and_recovery_metadata',
  'provider_and_operational_copies',
] as const satisfies readonly DataAccessExportSurfaceId[];

export type DataAccessExportPreparationRequest = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION;
  format: 'json_v1';
  surfaceIds: readonly DataAccessExportSurfaceId[];
};

export type DataAccessExportPreparationIssueCode =
  | 'assembly_not_integrated'
  | 'mixed_policy_projection_unreviewed'
  | 'mobile_companion_export_not_implemented'
  | 'provider_disposition_unresolved'
  | 'rate_limit_not_integrated'
  | 'secure_delivery_not_implemented';

export type DataAccessExportPreparationResult =
  | {
      status: 'rejected';
      code:
        | 'identity_reverification_failed'
        | 'identity_reverification_unavailable'
        | 'request_invalid';
    }
  | {
      status: 'blocked';
      schemaVersion: typeof DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION;
      format: 'json_v1';
      identityReverified: true;
      reusableAuthorization: false;
      selectedSurfaceIds: readonly DataAccessExportSurfaceId[];
      tablePolicies: readonly DataAccessExportTablePolicy[];
      issueCodes: readonly DataAccessExportPreparationIssueCode[];
    };

export type VerifyCurrentPassword = (input: {
  userId: string;
  password: string;
}) => Promise<boolean>;

const REQUEST_KEYS = ['format', 'schemaVersion', 'surfaceIds'] as const;
const ALWAYS_BLOCKED_ISSUES: readonly DataAccessExportPreparationIssueCode[] = [
  'assembly_not_integrated',
  'mobile_companion_export_not_implemented',
  'rate_limit_not_integrated',
  'secure_delivery_not_implemented',
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasExactKeys = (value: Record<string, unknown>): boolean => {
  const keys = Object.keys(value).sort();
  const expected = [...REQUEST_KEYS].sort();
  return (
    keys.length === expected.length &&
    keys.every((key, index) => key === expected[index])
  );
};

export const parseDataAccessExportPreparationRequest = (
  value: unknown,
): DataAccessExportPreparationRequest | null => {
  if (!isRecord(value) || !hasExactKeys(value)) return null;
  if (
    value.schemaVersion !== DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION ||
    value.format !== 'json_v1' ||
    !Array.isArray(value.surfaceIds) ||
    value.surfaceIds.length === 0
  ) {
    return null;
  }

  const uniqueSurfaceIds = new Set<string>();
  for (const surfaceId of value.surfaceIds) {
    if (
      typeof surfaceId !== 'string' ||
      !DATA_ACCESS_EXPORT_SURFACE_IDS.includes(
        surfaceId as DataAccessExportSurfaceId,
      ) ||
      uniqueSurfaceIds.has(surfaceId)
    ) {
      return null;
    }
    uniqueSurfaceIds.add(surfaceId);
  }

  return value as DataAccessExportPreparationRequest;
};

export const prepareDataAccessExport = async (input: {
  userId: string;
  password: string;
  request: unknown;
  verifyCurrentPassword: VerifyCurrentPassword;
}): Promise<DataAccessExportPreparationResult> => {
  const request = parseDataAccessExportPreparationRequest(input.request);
  const userId = input.userId.trim();
  if (!request || !userId || !input.password) {
    return { status: 'rejected', code: 'request_invalid' };
  }

  let passwordVerified: boolean;
  try {
    passwordVerified = await input.verifyCurrentPassword({
      userId,
      password: input.password,
    });
  } catch {
    return {
      status: 'rejected',
      code: 'identity_reverification_unavailable',
    };
  }

  if (!passwordVerified) {
    return { status: 'rejected', code: 'identity_reverification_failed' };
  }

  const selectedSurfaceIds = [...request.surfaceIds];
  const tablePolicies = DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
    (policy) =>
      policy.surfaceId !== null &&
      selectedSurfaceIds.includes(policy.surfaceId),
  );
  const issueCodes = [...ALWAYS_BLOCKED_ISSUES];

  if (
    tablePolicies.some((policy) => policy.rowScope === 'mixed_policy_review')
  ) {
    issueCodes.push('mixed_policy_projection_unreviewed');
  }
  if (selectedSurfaceIds.includes('provider_and_operational_copies')) {
    issueCodes.push('provider_disposition_unresolved');
  }

  return {
    status: 'blocked',
    schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
    format: 'json_v1',
    identityReverified: true,
    reusableAuthorization: false,
    selectedSurfaceIds,
    tablePolicies,
    issueCodes,
  };
};