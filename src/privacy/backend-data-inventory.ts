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
    category: 'identity_and_authentication',
    contains:
      'Email, password hash, display name, avatar URL, device metadata, session state, refresh-token hashes, password-reset token hashes and owner-scoped push registration routing metadata including provider/platform and opaque device delivery credential.',
    purpose:
      'Account registration, authentication, profile access, session management, password recovery and a provider-neutral device registration seam for separately gated notification delivery.',
    ownership: 'account_owned',
    retention:
      'Account lifetime plus session/token expiry or revocation. A maximum cleanup interval for expired rows is not yet codified. Push registrations remain account-owned until invalidation/replacement or account deletion.',
    deletion:
      'Authenticated account deletion removes the user row and cascades owned device, session, password-reset and push-registration records. Push registrations also support owner-scoped invalidation before account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Profile update, password change/reset, sign-out, session management, supported device notification registration/invalidation and authenticated account deletion. External push delivery remains separately gated.',
  },
  {
    id: 'push_delivery_operations',
    tables: ['push_delivery_outbox'],
    category: 'notification_delivery_operations',
    contains:
      'Owner and device identifiers, bounded notification title/body/destination, idempotency identity, retry/lease state, provider message identifier and bounded terminal error code. Raw APNs/FCM delivery credentials and raw provider responses are not stored in the outbox.',
    purpose:
      'Durable idempotent per-device notification delivery with claim fencing, bounded retries and restart-safe provider-neutral worker state.',
    ownership: 'account_owned',
    retention:
      'Account-owned operational state until account deletion or a separately reviewed post-terminal cleanup policy. No production cleanup scheduler is activated by source completion.',
    deletion:
      'Rows cascade with account deletion. Future bounded terminal-row cleanup may shorten retention only under a reviewed operational policy.',
    transmission: ['internal_only', 'provider_boundary'],
    userControls:
      'Delivery state follows authenticated notification eligibility and device registration controls; account deletion removes the durable outbox. Provider delivery remains separately gated.',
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
      'Source-enforced 30-day expiry. Completion removes owner identity; a bounded source purge command exists, but operational scheduling is not activated.',
    deletion:
      'Owner identity is removed atomically with account deletion. The source purge command deletes only expired rows in bounded batches; operational execution remains authorization-gated.',
    transmission: ['authenticated_api'],
    userControls:
      'Initiate receipt-enabled account deletion and query bounded status using the opaque request identity and secret.',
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
      'Authenticated account ID, bounded rate-limit policy/window state, opaque export request and artifact references, versioned selected-surface metadata, SHA-256 request/artifact/grant hashes, private object key, content length, bounded lifecycle timestamps and cleanup claim state. Passwords, raw idempotency keys, raw download-grant tokens, reusable authorization proofs, sessions, access/refresh tokens and export payload bytes are not stored in these tables.',
    purpose:
      'Atomic multi-instance throttling, durable replay-safe audit identity, owner-scoped short-lived export lifecycle metadata, hash-only download authorization state and restart-safe external-byte cleanup coordination while the public export capability remains disabled by default.',
    ownership: 'account_owned',
    retention:
      'Rate-limit state is reset in place for each fixed window. Export artifact metadata carries source-enforced expiry no later than 24 hours after creation and grants no later than 15 minutes after issuance. Request audit rows remain owner-bound until account deletion unless a shorter reviewed policy is introduced. External object-storage deletion remains provider/deployment-gated.',
    deletion:
      'Database rows cascade on account deletion, but account deletion must first confirm private export-object cleanup so metadata cascade cannot orphan external bytes. Source cleanup claims are lease/retry-safe and may mark an artifact deleted only after private storage confirms deletion; production scheduling/provider execution is not activated by source completion.',
    transmission: ['internal_only'],
    userControls:
      'The authenticated user can initiate a structurally valid preparation attempt; future status/download controls remain disabled. Audit/lifecycle rows are not directly editable and are removed with account deletion after required external-byte cleanup.',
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
      'Until user deletion of supported records or account deletion; immutable historical provenance may remain inside completed workout or Coach records until those records are deleted.',
    deletion:
      'Entity-specific delete/tombstone flows where supported and database cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Edit/delete supported records, synchronize tombstones and delete the account. Provider transmission remains capability-gated.',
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
      'Create/edit/delete supported templates, programs and custom exercises; delete the account. Completed-history controls remain product-specific.',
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
      'Private Lab document metadata, extracted source values and laboratory reference intervals, per-field extraction confidence, user review state, normalized confirmed biomarker results, bounded processing-job state and bounded interpretation-run audit metadata such as provider/model identifiers, versions, counts, latency, token usage and terminal error code. Raw document bytes, raw provider payloads and generated finding text are not stored in the audit table.',
    purpose:
      'Private document ingestion, explicit review before confirmation, longitudinal biomarker history, reference-classification trends, bounded asynchronous extraction and reproducible minimum-metadata interpretation audit.',
    ownership: 'account_owned',
    retention:
      'Account lifetime unless a shorter Labs document/history policy is introduced. Raw private objects follow the owned Lab document lifecycle and must not outlive account deletion.',
    deletion:
      'Before account-row deletion, dedicated Labs cleanup enumerates owner-scoped private object keys and deletes the raw objects fail-closed; database rows, including interpretation audit metadata, then cascade from the user/document ownership graph.',
    transmission: ['authenticated_api', 'internal_only', 'provider_boundary'],
    userControls:
      'Upload supported documents when the gated ingestion runtime is available, review/correct/exclude extracted rows before confirmation, inspect confirmed history, receive bounded interpretation only when separately enabled, export account-owned metadata and delete the account. Provider activation remains separately gated.',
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
      'Required while operations or conflicts remain relevant. A bounded post-terminal cleanup interval is not yet specified.',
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
      'Account lifetime unless a shorter Coach-history policy is introduced. No independent maximum retention is currently codified.',
    deletion: 'Database cascade on account deletion.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Review generated history and delete the account. Automatic application is prohibited.',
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
      'Edit the Social profile, follow/unfollow, approve/reject requests, block/unblock and delete the account.',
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
      'Story metadata and audience, owner archive state, viewed state, private Like/reaction edges, Close Friends membership, bounded reply bodies, Highlights and item ordering, fail-closed Story push preferences, workout-post content, comments, reactions, notification metadata and bounded write-rate state. Story image bytes remain in managed object storage rather than PostgreSQL.',
    purpose:
      'Social Stories and workout publishing, audience enforcement, owner viewer/archive/Highlight surfaces, bounded engagement and replies, in-app notifications, a disabled-by-default external-push preference seam, anti-abuse throttling and feed delivery.',
    ownership: 'account_owned',
    retention:
      'Stories leave the active surface after 24 hours and are retained in the owner archive until explicit Story/account deletion so approved media can back Archive and Highlights. Likes, reactions, replies and interaction notifications are ephemeral to the active Story lifecycle and are cleared on Story expiry/deletion or relevant blocking. Close Friends membership, Highlights and push preferences persist until their supported removal/change or account deletion.',
    deletion:
      'Story expiry archives the Story while clearing ephemeral interactions without deleting retained approved media. Explicit Story deletion removes the Story lifecycle and uses the managed-media cleanup pipeline. Unfollow removes the now-invalid directional Close Friends membership; block removes Close Friends membership and interactions in both directions. Account deletion cascades owner-scoped rows after required managed-object cleanup.',
    transmission: [
      'authenticated_api',
      'public_social_api',
      'provider_boundary',
    ],
    userControls:
      'Create/delete Stories and posts; select Followers or Close Friends Story audience; add/remove Close Friends; view owned Story viewers; Like/react/reply where authorized; manage Archive and Highlights; store a fail-closed interaction-push preference without activating an external provider; manage workout reactions/relationships; report content; and delete the account.',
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
      'Policy-controlled audit lifetime. Source account deletion cascades account-linked rows, but legal/policy requirements for independent audit retention require explicit review before activation.',
    deletion:
      'Current account-deletion cascades apply where declared; operational deletion must respect authorized audit and restriction policy.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'Submit reports, use supported appeal/review flows and delete the account. Users cannot directly rewrite moderation audit history.',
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
      'Private upload quarantine, moderation, controlled delivery, manual review, appeals, cleanup and reproducible review evidence.',
    ownership: 'mixed_policy_controlled',
    retention:
      'Asset state carries explicit expiry/retention timestamps. Cleanup can be delayed by a bounded legal hold; event/evidence retention is policy-controlled and must not be assumed to match account lifetime.',
    deletion:
      'Asset/account cascades plus explicit object-cleanup operations. Legal holds block destructive cleanup only until their authorized expiry.',
    transmission: [
      'authenticated_api',
      'provider_boundary',
      'public_social_api',
    ],
    userControls:
      'Delete supported media/content, submit appeals and delete the account. Review evidence and active legal holds are not directly editable by the user.',
    exceptionalRetention:
      'Every legal hold requires a bounded reason code and expiry. Production policy, reviewer access and evidence-export deletion remain authorization-gated.',
  },
  {
    id: 'shared_catalogs_and_provider_cache',
    tables: ['exercise_catalog', 'food_catalog', 'food_cache'],
    category: 'shared_reference_and_provider_cache',
    contains:
      'Shared exercise data, normalized food catalog records, provider attribution and cached provider responses/lookup metadata.',
    purpose:
      'Reference lookup, food search/barcode functionality, attribution and provider request reduction.',
    ownership: 'service_shared',
    retention:
      'Not tied to one account. Provider terms, attribution requirements and cache expiry must define retention; permanent provider caching is not assumed.',
    deletion:
      'Service-level catalog/cache maintenance rather than account deletion. User-created account-scoped Nutrition items are stored separately.',
    transmission: ['authenticated_api', 'provider_boundary'],
    userControls:
      'No direct deletion control for shared catalogs; users control their own diary, templates and account-scoped library data.',
  },
];
