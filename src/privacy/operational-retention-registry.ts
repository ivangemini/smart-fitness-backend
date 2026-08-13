import { OPERATIONAL_RETENTION_AUXILIARY_SURFACES } from './operational-retention-auxiliary-surfaces.js';

export type OperationalDataOwner =
  | 'application'
  | 'infrastructure'
  | 'product_support'
  | 'security'
  | 'trust_safety';

export type OperationalRetentionRule =
  | { kind: 'days'; days: number }
  | { kind: 'record_expiry' }
  | { kind: 'unset_blocker' }
  | { kind: 'zero' };

export type AccountDeletionRelationship =
  | 'account_scoped_cleanup_required'
  | 'aggregate_not_account_scoped'
  | 'exceptional_retention_review_required'
  | 'not_account_scoped';

export type OperationalRetentionSurface = {
  id: string;
  owner: OperationalDataOwner;
  purpose: string;
  allowedDataClasses: readonly string[];
  forbiddenDataClasses: readonly string[];
  accessBoundary: string;
  retention: OperationalRetentionRule;
  deletionMechanism: string;
  failureEvidence: string;
  accountDeletion: AccountDeletionRelationship;
  sourceEvidence: readonly string[];
  activationBlocked: boolean;
  blocker?: string;
};

export const OPERATIONAL_RETENTION_SURFACE_IDS = [
  'application_logs',
  'reverse_proxy_logs',
  'database_backups',
  'private_media_quarantine',
  'private_media_normalized_masters',
  'private_laboratory_documents',
  'media_delivery_derivatives',
  'data_access_export_artifacts',
  'email_delivery_metadata',
  'model_provider_requests',
  'content_moderation_provider_requests',
  'media_classifier_provider_requests',
  'media_ocr_provider_requests',
  'food_provider_cache',
  'ci_failure_artifacts',
  'release_evidence_artifacts',
  'support_diagnostic_exports',
  'review_evidence_exports',
  'incident_response_copies',
] as const;

export const OPERATIONAL_RETENTION_REGISTRY: readonly OperationalRetentionSurface[] =
  [
    {
      id: 'application_logs',
      owner: 'application',
      purpose:
        'Runtime health, request correlation, error diagnosis and security investigation.',
      allowedDataClasses: [
        'timestamp',
        'severity',
        'request_id',
        'route_template',
        'http_method',
        'status_code',
        'bounded_error_code',
        'duration_ms',
      ],
      forbiddenDataClasses: [
        'authorization_headers',
        'cookies',
        'request_bodies',
        'response_bodies',
        'passwords',
        'access_or_refresh_tokens',
        'provider_credentials',
        'raw_health_fitness_or_nutrition_records',
      ],
      accessBoundary:
        'Application operators with an approved operational need.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'The runtime emits structured stdout logs; the external log sink must enforce expiry and deletion.',
      failureEvidence:
        'The log platform must expose retention configuration and deletion/expiry failures.',
      accountDeletion: 'aggregate_not_account_scoped',
      sourceEvidence: ['src/plugins/logger.ts', 'src/app/createApp.ts'],
      activationBlocked: true,
      blocker:
        'Production log destination, maximum retention, access roles and deletion evidence are not configured in source.',
    },
    {
      id: 'reverse_proxy_logs',
      owner: 'infrastructure',
      purpose:
        'Transport diagnostics, abuse response and edge availability monitoring.',
      allowedDataClasses: [
        'timestamp',
        'request_id',
        'http_method',
        'route_or_path',
        'status_code',
        'duration_ms',
        'coarsened_network_metadata',
      ],
      forbiddenDataClasses: [
        'authorization_headers',
        'cookies',
        'query_secrets',
        'request_bodies',
        'response_bodies',
      ],
      accessBoundary: 'Infrastructure and security operators only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Must be enforced by the selected reverse proxy or hosting platform.',
      failureEvidence:
        'The hosting platform must expose retention and deletion status.',
      accountDeletion: 'aggregate_not_account_scoped',
      sourceEvidence: ['docs/privacy/backend-data-inventory.md'],
      activationBlocked: true,
      blocker:
        'No selected production reverse-proxy platform or bounded retention contract exists.',
    },
    {
      id: 'database_backups',
      owner: 'infrastructure',
      purpose:
        'Disaster recovery and validated restoration of the authoritative PostgreSQL service.',
      allowedDataClasses: [
        'encrypted_database_snapshot',
        'backup_timestamp',
        'integrity_metadata',
      ],
      forbiddenDataClasses: [
        'plaintext_backup_credentials',
        'unbounded_ad_hoc_exports',
      ],
      accessBoundary:
        'Named database recovery operators through audited access.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'The database provider must expire backup generations and support documented deletion after account/database retirement.',
      failureEvidence:
        'Backup inventory, restoration evidence, expiry status and deletion failures.',
      accountDeletion: 'exceptional_retention_review_required',
      sourceEvidence: ['docs/privacy/backend-data-inventory.md'],
      activationBlocked: true,
      blocker:
        'Backup provider, generation schedule, maximum lifetime and account-deletion propagation are not defined.',
    },
    {
      id: 'private_media_quarantine',
      owner: 'trust_safety',
      purpose:
        'Private upload validation and moderation before any public delivery.',
      allowedDataClasses: [
        'private_object',
        'asset_id',
        'declared_media_type',
        'expiry_timestamp',
      ],
      forbiddenDataClasses: ['public_acl', 'permanent_origin_without_expiry'],
      accessBoundary: 'Media workers and explicitly authorized reviewers only.',
      retention: { kind: 'record_expiry' },
      deletionMechanism:
        'Asset expiry and cleanup operations remove private origins; bounded legal holds may delay deletion until expiry.',
      failureEvidence:
        'Cleanup operation state, attempt count, bounded error code and cleanup event history.',
      accountDeletion: 'account_scoped_cleanup_required',
      sourceEvidence: [
        'src/schema/social-media-assets.ts',
        'src/schema/social-media-cleanup-operations.ts',
      ],
      activationBlocked: true,
      blocker:
        'The object-storage provider and cleanup worker require authorized deployment and provider-specific lifecycle evidence.',
    },
    {
      id: 'private_media_normalized_masters',
      owner: 'trust_safety',
      purpose:
        'Private normalized input for classifier, OCR, review and derivative generation.',
      allowedDataClasses: [
        'private_normalized_object',
        'sha256',
        'dimensions',
        'media_type',
      ],
      forbiddenDataClasses: [
        'public_acl',
        'raw_ocr_text',
        'provider_credentials',
      ],
      accessBoundary:
        'Media moderation/delivery workers and explicitly authorized reviewers only.',
      retention: { kind: 'record_expiry' },
      deletionMechanism:
        'Cleanup operations remove private moderation objects after delivery/rejection/deletion and any bounded hold.',
      failureEvidence:
        'Cleanup operation/event records with state version, attempts and bounded error codes.',
      accountDeletion: 'account_scoped_cleanup_required',
      sourceEvidence: [
        'src/schema/social-media-assets.ts',
        'src/schema/social-media-cleanup-operations.ts',
      ],
      activationBlocked: true,
      blocker:
        'Provider lifecycle configuration and deployed cleanup-worker evidence are authorization-gated.',
    },
    {
      id: 'private_laboratory_documents',
      owner: 'application',
      purpose:
        'Retain owner-scoped private laboratory source documents long enough to support review, provenance and explicitly authorized reprocessing.',
      allowedDataClasses: [
        'private_laboratory_source_object',
        'owner_scoped_object_key',
        'declared_media_type',
        'declared_byte_size',
      ],
      forbiddenDataClasses: [
        'public_acl',
        'public_object_url',
        'routine_log_content',
        'unrelated_account_data',
      ],
      accessBoundary:
        'Labs upload/processing and account-cleanup services through the private object-storage boundary only.',
      retention: { kind: 'unset_blocker' },
      deletionMechanism:
        'Account deletion enumerates owner Labs document keys and deletes every private object before database cascade. Any future standalone document-retention expiry requires a separately reviewed bounded policy.',
      failureEvidence:
        'Owner cleanup fails closed when object inventory is unknown, required storage is unavailable, or deletion fails; database account deletion remains blocked.',
      accountDeletion: 'account_scoped_cleanup_required',
      sourceEvidence: [
        'src/schema/labs.ts',
        'src/services/labs/lab-account-cleanup-service.ts',
        'src/routes/auth/index.ts',
      ],
      activationBlocked: true,
      blocker:
        'Production Labs object storage and an independent maximum source-document retention period are not authorized or configured.',
    },
    {
      id: 'media_delivery_derivatives',
      owner: 'infrastructure',
      purpose:
        'Controlled delivery of approved avatars and workout-post images.',
      allowedDataClasses: [
        'approved_derivative',
        'public_descriptor',
        'delivery_version',
      ],
      forbiddenDataClasses: [
        'quarantine_origin',
        'normalized_private_master',
        'moderation_payload',
      ],
      accessBoundary:
        'Public read only for approved descriptors; mutation through the delivery worker.',
      retention: { kind: 'record_expiry' },
      deletionMechanism:
        'Delivery cleanup removes derivatives and invalidates metadata after source deletion or lifecycle expiry.',
      failureEvidence:
        'Cleanup operation/event state and provider delivery errors.',
      accountDeletion: 'account_scoped_cleanup_required',
      sourceEvidence: [
        'src/schema/social-media-assets.ts',
        'src/schema/social-media-cleanup-operations.ts',
      ],
      activationBlocked: true,
      blocker:
        'CDN/provider invalidation and deletion evidence require an authorized managed-media deployment.',
    },
    {
      id: 'data_access_export_artifacts',
      owner: 'application',
      purpose:
        'Short-lived private storage and authenticated backend delivery of a user-requested data export artifact.',
      allowedDataClasses: [
        'private_user_export_json',
        'artifact_reference',
        'sha256',
        'content_length',
        'expiry_timestamp',
      ],
      forbiddenDataClasses: [
        'public_acl',
        'public_object_url',
        'raw_download_grant_token_persistence',
        'passwords',
        'access_or_refresh_tokens',
        'provider_credentials',
      ],
      accessBoundary:
        'Private object storage is read only by backend export delivery after authenticated owner and short-lived grant authorization.',
      retention: { kind: 'record_expiry' },
      deletionMechanism:
        'Durable artifact metadata expires within 24 hours. A source cleanup processor claims due work with bounded attempts and recoverable leases, and marks an artifact deleted only after private storage deletion succeeds; provider execution remains deployment-gated.',
      failureEvidence:
        'Artifact/grant/cleanup rows retain bounded lifecycle state, claim attempts, lease expiry and error codes; exact content-length and SHA-256 remain required before availability and delivery.',
      accountDeletion: 'account_scoped_cleanup_required',
      sourceEvidence: [
        'src/privacy/data-access-export-delivery-contract.ts',
        'src/privacy/data-access-export-storage.ts',
        'src/privacy/data-access-export-delivery.ts',
        'src/schema/data-access-export-delivery.ts',
        'src/repositories/data-access-export-delivery-repository.ts',
        'src/repositories/data-access-export-cleanup-operation-repository.ts',
        'src/services/data-access-export-cleanup/data-access-export-cleanup-service.ts',
      ],
      activationBlocked: true,
      blocker:
        'No selected production object-storage environment, deployed/scheduled cleanup execution, or provider-specific lifecycle/deletion evidence exists; export HTTP/runtime composition also remains disabled.',
    },
    ...OPERATIONAL_RETENTION_AUXILIARY_SURFACES,
  ];
