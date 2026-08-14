export type BackendDataOwnership =
  'account_owned' | 'mixed_policy_controlled' | 'service_shared';

export type BackendDataTransmission =
  | 'authenticated_api'
  | 'internal_only'
  | 'provider_boundary'
  | 'public_social_api';

export type BackendDataInventoryGroup = {
  id: string;
  tables: readonly string[];
  category: string;
  contains: string;
  purpose: string;
  ownership: BackendDataOwnership;
  retention: string;
  deletion: string;
  transmission: readonly BackendDataTransmission[];
  userControls: string;
  exceptionalRetention?: string;
};

export const BACKEND_DATA_INVENTORY: readonly BackendDataInventoryGroup[] = [
  {
    id: 'identity_and_authentication',
    tables: [
      'users',
      'devices',
      'sessions',
      'password_reset_tokens',
      'push_device_registrations',
    ],
    category: 'identity_authentication_and_device_delivery_identity',
    contains:
      'Email, password hash, display name, avatar URL, device metadata, session state, refresh-token hashes, password-reset token hashes and owner-scoped push registration routing metadata including provider/platform and opaque device delivery token.',
    purpose:
      'Account registration, authentication, profile access, session management, password recovery and a provider-neutral device registration seam for separately gated notification delivery.',
    ownership: 'account_owned',
    retention:
      'Account lifetime plus session/token expiry or revocation. Push registrations remain only while active or invalidated within the account-owned device lifecycle; no independent production delivery retention is activated.',
    deletion:
      'Authenticated account deletion removes the user row and cascades owned device, session, password-reset and push-registration records. Push registrations also support owner-scoped invalidation before account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Profile update, password change/reset, sign-out, session management, device notification registration/invalidation through supported clients and authenticated account deletion. External push delivery remains separately gated.',
  },
  {
    id: 'account_deletion_confirmation',
    tables: ['account_deletion_receipts'],
    category: 'account_deletion_confirmation',
    contains:
      'Opaque deletion request UUID, SHA-256 status-secret hash, bounded state/blocker codes, expiry/completion timestamps and owner user ID only until completion.',
    purpose:
      'Restart-safe confirmation after account deletion commits but the final HTTP response is uncertain.',
    ownership: 'mixed_policy_controlled',
    retention:
      'Source-enforced 30-day expiry. Completion removes owner identity; bounded source purge exists but operational scheduling is not activated.',
    deletion:
      'Owner identity is removed atomically with account deletion; expired receipt rows are eligible for bounded purge.',
    transmission: ['authenticated_api'],
    userControls:
      'Initiate receipt-enabled account deletion and query bounded status with the opaque request identity and secret.',
  },
  {
    id: 'data_access_export_controls',
    tables: [
      'data_access_export_attempt_limits',
      'data_access_export_requests',
      'data_access_export_artifacts',
      'data_access_export_download_grants',
      'data_access_export_cleanup_operations',
    ],
    category: 'privacy_request_abuse_audit_and_delivery_controls',
    contains:
      'Authenticated account ID, bounded rate-limit state, opaque export references, hash-only grants, private object key, bounded lifecycle timestamps and cleanup claim state; reusable authorization secrets and export payload bytes are excluded.',
    purpose:
      'Atomic throttling, durable replay-safe audit identity and restart-safe private export lifecycle coordination while public delivery remains disabled by default.',
    ownership: 'account_owned',
    retention:
      'Rate-limit state resets by fixed window; artifact metadata expires no later than 24 hours after creation and grants no later than 15 minutes after issuance unless a reviewed policy changes these bounds.',
    deletion:
      'Rows cascade on account deletion only after required private export-object cleanup has been confirmed.',
    transmission: ['internal_only'],
    userControls:
      'Authenticated users can initiate supported preparation flows; lifecycle metadata is removed with account deletion after required external-byte cleanup.',
  },
  {
    id: 'private_fitness_and_profile',
    tables: [
      'fitness_profiles',
      'user_limitations',
      'recovery_check_ins',
      'weight_history',
      'body_measurements',
    ],
    category: 'fitness_profile_and_health_context',
    contains:
      'Profile calculation inputs, body weight, typed measurements, self-reported limitations and recovery check-ins.',
    purpose:
      'Progress tracking, deterministic calculations, synchronization and bounded Coach safety context.',
    ownership: 'account_owned',
    retention:
      'Until supported record deletion or account deletion; immutable historical provenance may remain inside completed records until those records are deleted.',
    deletion:
      'Entity-specific delete/tombstone flows where supported and database cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Edit/delete supported records, synchronize tombstones and delete the account; provider transmission remains capability-gated.',
  },
  {
    id: 'private_workouts',
    tables: [
      'workout_templates',
      'workout_sessions',
      'workout_session_exercises',
      'workout_sets',
      'training_programs',
      'custom_exercises',
    ],
    category: 'workout_and_training_history',
    contains:
      'Templates, programs, custom exercise definitions, completed sessions, exercise references, sets, loads, repetitions, RPE and safety provenance.',
    purpose:
      'Workout planning, logging, progress analysis, synchronization and Strength Coach calculations.',
    ownership: 'account_owned',
    retention: 'Until record deletion where supported or account deletion.',
    deletion:
      'Entity-specific delete/tombstone flows for mutable synchronized records and cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Create/edit/delete supported templates, programs and custom exercises and delete the account.',
  },
  {
    id: 'private_nutrition',
    tables: [
      'food_entries',
      'meal_templates',
      'nutrition_targets',
      'nutrition_library_items',
    ],
    category: 'nutrition_history_and_preferences',
    contains:
      'Consumed food entries, reusable meal snapshots, calorie/macro targets and account-scoped Nutrition library items.',
    purpose:
      'Nutrition diary, target tracking, synchronization and deterministic Nutrition Coach review.',
    ownership: 'account_owned',
    retention: 'Until record deletion where supported or account deletion.',
    deletion:
      'Entity-specific delete/tombstone flows and database cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Edit/delete diary, template, target and library data through supported flows or delete the account.',
  },
  {
    id: 'private_laboratory_data',
    tables: [
      'lab_documents',
      'lab_result_drafts',
      'lab_results',
      'lab_processing_jobs',
      'lab_interpretation_runs',
    ],
    category: 'private_laboratory_documents_and_results',
    contains:
      'Private Lab document metadata, extracted values and reference intervals, extraction confidence, user review state, normalized confirmed biomarkers, processing state and bounded interpretation-run audit metadata. Raw document bytes, provider payloads and generated finding text are excluded from the audit table.',
    purpose:
      'Private ingestion, explicit review before confirmation, longitudinal biomarker history, bounded extraction and reproducible minimum-metadata interpretation audit.',
    ownership: 'account_owned',
    retention:
      'Account lifetime unless a shorter Labs policy is reviewed. Private objects follow the owned Lab document lifecycle and must not outlive account deletion.',
    deletion:
      'Dedicated Labs cleanup removes owner-scoped private objects before database rows cascade from the account/document ownership graph.',
    transmission: ['authenticated_api', 'internal_only', 'provider_boundary'],
    userControls:
      'Upload when gated ingestion is available, review/correct/exclude extracted rows, inspect confirmed history, use interpretation only when separately enabled, export owned metadata and delete the account.',
  },
  {
    id: 'synchronization_control',
    tables: ['sync_operations', 'conflicts'],
    category: 'synchronization_metadata_and_payloads',
    contains:
      'Versioned operation payloads, entity IDs, revisions, idempotency keys, device identity, conflict snapshots and resolution audit metadata.',
    purpose:
      'Offline delivery, authoritative revisions, duplicate safety, conflict detection and explicit resolution.',
    ownership: 'account_owned',
    retention:
      'Required while operations or conflicts remain relevant; a bounded post-terminal cleanup interval is not yet specified.',
    deletion:
      'Terminal workflow cleanup where implemented and database cascade on account deletion.',
    transmission: ['authenticated_api'],
    userControls:
      'Retry synchronization, explicitly resolve eligible conflicts and delete the account.',
  },
  {
    id: 'coach_runs',
    tables: ['coach_runs', 'coach_agent_runs'],
    category: 'structured_coach_history',
    contains:
      'Versioned structured context/output, statuses, validation issues, snapshot hashes, provider/model identifiers, attempts, latency and token usage. Hidden chain-of-thought is excluded.',
    purpose:
      'Deterministic review, proposal confirmation, provenance, auditability and retry-safe background execution.',
    ownership: 'account_owned',
    retention:
      'Account lifetime unless a shorter Coach-history policy is introduced.',
    deletion: 'Database cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Review generated history and delete the account; automatic application is prohibited.',
  },
  {
    id: 'social_identity_and_graph',
    tables: [
      'social_profiles',
      'social_follows',
      'social_follow_requests',
      'social_blocks',
    ],
    category: 'social_identity_and_relationships',
    contains:
      'Public profile fields, usernames, relationship edges, follow requests and block relationships.',
    purpose:
      'Public profiles, relationship visibility, feed selection and abuse prevention.',
    ownership: 'account_owned',
    retention: 'Account lifetime or until relationship/profile changes.',
    deletion: 'Table-specific ownership cascades on account deletion.',
    transmission: [
      'authenticated_api',
      'public_social_api',
      'provider_boundary',
    ],
    userControls:
      'Edit Social profile, follow/unfollow, approve/reject requests, block/unblock and delete the account.',
  },
  {
    id: 'social_content_and_engagement',
    tables: [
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
      'social_write_rate_limits',
    ],
    category: 'social_content_and_activity',
    contains:
      'Story metadata/audience/archive state, viewed state, private interaction edges, Close Friends membership, bounded replies, Highlights, fail-closed Story push preferences, workout posts/comments/reactions, in-app notifications and write-rate state.',
    purpose:
      'Stories and workout publishing, audience enforcement, owner surfaces, bounded engagement/replies, in-app notifications, disabled-by-default external-push preference state, throttling and feed delivery.',
    ownership: 'account_owned',
    retention:
      'Stories leave the active surface after 24 hours and remain in owner Archive until explicit deletion; ephemeral Story interactions clear according to lifecycle policy while persistent owner-managed settings remain until change or account deletion.',
    deletion:
      'Story lifecycle cleanup, relationship/block cleanup and account deletion cascades apply according to ownership after required managed-object cleanup.',
    transmission: [
      'authenticated_api',
      'public_social_api',
      'provider_boundary',
    ],
    userControls:
      'Create/delete Stories and posts, manage audience/Close Friends/viewers/replies/Archive/Highlights, store fail-closed push preference state, manage interactions and delete the account.',
  },
  {
    id: 'social_safety_and_moderation',
    tables: [
      'social_reports',
      'social_moderation_actions',
      'social_moderation_restrictions',
      'social_moderation_restriction_actions',
      'social_content_moderation_runs',
    ],
    category: 'trust_safety_and_audit',
    contains:
      'Reports, bounded reason codes, moderation decisions, restrictions, action history, content hashes, category signals and provider/model audit metadata. Raw provider payloads and raw moderated text are excluded from moderation runs.',
    purpose:
      'Abuse reporting, deterministic policy enforcement, reviewer accountability and restriction history.',
    ownership: 'mixed_policy_controlled',
    retention:
      'Policy-controlled audit lifetime; independent legal/policy retention requires explicit review before activation.',
    deletion:
      'Current account-deletion cascades apply where declared; operational deletion must respect authorized audit policy.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Submit reports, use supported appeal/review flows and delete the account; users cannot rewrite moderation audit history.',
    exceptionalRetention:
      'Do not introduce legal-hold or audit-retention exceptions without a documented purpose, access control, expiry and deletion path.',
  },
  {
    id: 'social_media_governance',
    tables: [
      'social_media_appeals',
      'social_media_assets',
      'social_media_cleanup_events',
      'social_media_cleanup_operations',
      'social_media_legal_holds',
      'social_media_review_actions',
      'social_media_review_evidence_exports',
    ],
    category: 'private_media_moderation_and_cleanup',
    contains:
      'Asset ownership, private object keys, hashes, dimensions, bounded classifier/OCR signals, review decisions, appeals, cleanup state, evidence exports and legal-hold metadata. Raw OCR text and provider payloads are excluded.',
    purpose:
      'Private upload quarantine, moderation, controlled delivery, review, appeals, cleanup and reproducible review evidence.',
    ownership: 'mixed_policy_controlled',
    retention:
      'Asset state carries explicit expiry/retention timestamps; bounded legal holds may delay cleanup and evidence retention remains policy-controlled.',
    deletion:
      'Asset/account cascades plus explicit object cleanup; legal holds block destructive cleanup only until authorized expiry.',
    transmission: [
      'authenticated_api',
      'provider_boundary',
      'public_social_api',
    ],
    userControls:
      'Delete supported media/content, submit appeals and delete the account; evidence and active legal holds are not directly editable.',
    exceptionalRetention:
      'Every legal hold requires a bounded reason code and expiry; production policy, reviewer access and evidence-export deletion remain authorization-gated.',
  },
  {
    id: 'shared_catalogs_and_provider_cache',
    tables: ['exercise_catalog', 'food_catalog', 'food_cache'],
    category: 'shared_reference_and_provider_cache',
    contains:
      'Shared exercise data, normalized food catalog records, provider attribution and cached provider lookup metadata.',
    purpose:
      'Reference lookup, food search/barcode functionality, attribution and provider request reduction.',
    ownership: 'service_shared',
    retention:
      'Not tied to one account; provider terms, attribution requirements and cache expiry define retention.',
    deletion:
      'Service-level catalog/cache maintenance rather than account deletion. Account-scoped user Nutrition items are stored separately.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'No direct deletion control for shared catalogs; users control their own diary, templates and account-scoped library data.',
  },
];
