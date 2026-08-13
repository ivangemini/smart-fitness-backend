import type { OperationalRetentionSurface } from './operational-retention-registry.js';

export const OPERATIONAL_RETENTION_AUXILIARY_SURFACES: readonly OperationalRetentionSurface[] =
  [
    {
      id: 'email_delivery_metadata',
      owner: 'application',
      purpose:
        'Password-reset delivery and bounded delivery-failure diagnosis.',
      allowedDataClasses: [
        'delivery_timestamp',
        'template_identifier',
        'bounded_provider_message_id',
      ],
      forbiddenDataClasses: [
        'password_reset_token',
        'email_body',
        'provider_api_key',
      ],
      accessBoundary:
        'Authentication operations and named support/security operators.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Must be defined with the selected email provider and internal support tooling.',
      failureEvidence:
        'Provider delivery status and bounded error codes without reset tokens.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: ['docs/privacy/backend-data-inventory.md'],
      activationBlocked: true,
      blocker:
        'Email provider retention and deletion terms are not selected or verified.',
    },
    {
      id: 'model_provider_requests',
      owner: 'application',
      purpose:
        'Generate validated structured Coach proposals when the capability is explicitly enabled.',
      allowedDataClasses: [
        'minimum_structured_coach_context',
        'provider_model_identifier',
      ],
      forbiddenDataClasses: [
        'hidden_chain_of_thought',
        'credentials',
        'unrelated_account_data',
      ],
      accessBoundary: 'Backend provider adapter only; no direct mobile access.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Provider-side retention/deletion must be contractually and technically verified.',
      failureEvidence:
        'Bounded run status, attempts, latency and error codes in server-owned records.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: [
        'src/app/createApp.ts',
        'docs/privacy/backend-data-inventory.md',
      ],
      activationBlocked: true,
      blocker:
        'Provider selection, zero/limited-retention mode, region, training-use terms and deletion API are not authorized.',
    },
    {
      id: 'content_moderation_provider_requests',
      owner: 'trust_safety',
      purpose: 'Classify bounded Social text for abuse-policy enforcement.',
      allowedDataClasses: [
        'minimum_text_under_review',
        'policy_version',
        'request_id',
      ],
      forbiddenDataClasses: [
        'credentials',
        'unrelated_profile_data',
        'raw_provider_response_storage',
      ],
      accessBoundary: 'Backend moderation adapter only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Provider request retention/deletion must be verified before activation.',
      failureEvidence:
        'Bounded decision, reason codes, attempts and provider/model identifiers.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: [
        'src/app/createApp.ts',
        'docs/privacy/backend-data-inventory.md',
      ],
      activationBlocked: true,
      blocker: 'No authorized provider retention and deletion contract exists.',
    },
    {
      id: 'media_classifier_provider_requests',
      owner: 'trust_safety',
      purpose: 'Classify normalized private media before controlled delivery.',
      allowedDataClasses: [
        'private_normalized_media',
        'policy_version',
        'request_id',
      ],
      forbiddenDataClasses: [
        'credentials',
        'quarantine_object_key',
        'unrelated_account_data',
      ],
      accessBoundary: 'Backend media-classifier adapter only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Provider-side expiry/deletion must be verified before activation.',
      failureEvidence:
        'Bounded signals, decision, attempts, latency and provider/model identifiers.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: [
        'src/app/createApp.ts',
        'docs/privacy/backend-data-inventory.md',
      ],
      activationBlocked: true,
      blocker:
        'No authorized classifier provider retention and deletion contract exists.',
    },
    {
      id: 'media_ocr_provider_requests',
      owner: 'trust_safety',
      purpose:
        'Extract text from normalized private media for bounded moderation.',
      allowedDataClasses: ['private_normalized_media', 'request_id'],
      forbiddenDataClasses: [
        'raw_ocr_text_persistence',
        'credentials',
        'unrelated_account_data',
      ],
      accessBoundary: 'Backend OCR adapter only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Provider-side expiry/deletion must be verified before activation.',
      failureEvidence:
        'Only text hash/length, bounded decision metadata, attempts and latency.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: [
        'src/app/createApp.ts',
        'docs/privacy/backend-data-inventory.md',
      ],
      activationBlocked: true,
      blocker:
        'No authorized OCR provider retention and deletion contract exists.',
    },
    {
      id: 'food_provider_cache',
      owner: 'application',
      purpose:
        'Reduce food lookup/barcode provider requests while preserving attribution.',
      allowedDataClasses: [
        'normalized_food_record',
        'provider_attribution',
        'cache_expiry',
      ],
      forbiddenDataClasses: [
        'provider_credentials',
        'account_food_diary',
        'permanent_cache_without_terms',
      ],
      accessBoundary: 'Backend food repository and authenticated food API.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Cache expiry and provider-policy cleanup must be defined before activation.',
      failureEvidence: 'Cache source, timestamps and bounded provider errors.',
      accountDeletion: 'not_account_scoped',
      sourceEvidence: ['src/privacy/backend-data-inventory.ts'],
      activationBlocked: true,
      blocker:
        'Provider terms and maximum cache lifetime are not selected or enforced.',
    },
    {
      id: 'ci_failure_artifacts',
      owner: 'application',
      purpose:
        'Short-lived source/test failure diagnosis for pull requests and main.',
      allowedDataClasses: [
        'build_logs',
        'test_logs',
        'migration_logs',
        'synthetic_ci_evidence',
      ],
      forbiddenDataClasses: [
        'production_data',
        'provider_credentials',
        'real_user_tokens',
      ],
      accessBoundary:
        'Repository collaborators through GitHub Actions permissions.',
      retention: { kind: 'days', days: 3 },
      deletionMechanism: 'GitHub Actions artifact expiry.',
      failureEvidence: 'Workflow artifact metadata and run conclusion.',
      accountDeletion: 'not_account_scoped',
      sourceEvidence: ['.github/workflows/ci.yml'],
      activationBlocked: false,
    },
    {
      id: 'release_evidence_artifacts',
      owner: 'application',
      purpose:
        'Reproducible exact-source release, rollback and adversarial-validation evidence.',
      allowedDataClasses: [
        'run_id',
        'exact_source_shas',
        'bounded_test_evidence',
      ],
      forbiddenDataClasses: [
        'credentials',
        'production_user_data',
        'provider_payloads',
      ],
      accessBoundary:
        'Repository collaborators through GitHub Actions permissions.',
      retention: { kind: 'days', days: 30 },
      deletionMechanism: 'GitHub Actions artifact expiry.',
      failureEvidence: 'Fail-closed workflow result and artifact metadata.',
      accountDeletion: 'not_account_scoped',
      sourceEvidence: [
        'hon4olo/smart-fitness-app/.github/workflows/release-gate.yml',
        'hon4olo/smart-fitness-app/.github/workflows/adversarial-validation.yml',
      ],
      activationBlocked: false,
    },
    {
      id: 'support_diagnostic_exports',
      owner: 'product_support',
      purpose:
        'User-initiated troubleshooting with bounded release and aggregate sync metadata.',
      allowedDataClasses: [
        'exact_source_sha',
        'release_metadata',
        'aggregate_sync_counts',
      ],
      forbiddenDataClasses: [
        'email',
        'tokens',
        'ownership_ids',
        'entity_payloads',
        'health_values',
        'nutrition_text',
      ],
      accessBoundary:
        'Local user-initiated export only; no server collection exists.',
      retention: { kind: 'zero' },
      deletionMechanism: 'No backend persistence or background upload.',
      failureEvidence: 'Blocking mobile privacy-contract tests.',
      accountDeletion: 'not_account_scoped',
      sourceEvidence: [
        'hon4olo/smart-fitness-app/src/features/settings/supportDiagnosticsModel.ts',
        'hon4olo/smart-fitness-app/docs/architecture/privacy-safe-support-diagnostics.md',
      ],
      activationBlocked: false,
    },
    {
      id: 'review_evidence_exports',
      owner: 'trust_safety',
      purpose:
        'Reproducible bounded evidence for an authorized media-review decision.',
      allowedDataClasses: [
        'asset_id',
        'operator_id',
        'state_version',
        'sha256',
        'content_length',
      ],
      forbiddenDataClasses: [
        'raw_provider_payload',
        'raw_ocr_text',
        'provider_credentials',
      ],
      accessBoundary: 'Explicitly authorized reviewers only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Asset cascade removes database metadata; external exported bytes require a bounded destination lifecycle.',
      failureEvidence:
        'Export metadata and explicit destination deletion evidence.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: ['src/schema/social-media-review-evidence-exports.ts'],
      activationBlocked: true,
      blocker:
        'The export destination, maximum lifetime, access review and external-byte deletion mechanism are not defined.',
    },
    {
      id: 'incident_response_copies',
      owner: 'security',
      purpose:
        'Bounded investigation and recovery for a declared security incident.',
      allowedDataClasses: [
        'minimum_incident_evidence',
        'case_id',
        'integrity_hash',
        'expiry',
      ],
      forbiddenDataClasses: [
        'unscoped_database_dump',
        'unrelated_user_data',
        'indefinite_copy',
      ],
      accessBoundary:
        'Named incident responders under a case-specific authorization.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Case closure must trigger bounded evidence deletion or an authorized legal hold.',
      failureEvidence:
        'Case record, access log, hold/expiry state and deletion confirmation.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: ['docs/privacy/backend-data-inventory.md'],
      activationBlocked: true,
      blocker:
        'No incident evidence store, maximum lifetime, role model or deletion workflow is defined.',
    },
  ];
