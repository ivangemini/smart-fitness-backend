import type { AccountDeletionRelationship } from './operational-retention-registry.js';

export const ACCOUNT_DELETION_PLAN_VERSION = 1 as const;

export type AccountDeletionStepState =
  'blocked' | 'completed' | 'not_applicable' | 'pending' | 'unknown';

export type AccountDeletionLegalHoldState = 'active' | 'clear' | 'unknown';

export type AccountDeletionEvidence = {
  authentication: AccountDeletionStepState;
  legalHold: AccountDeletionLegalHoldState;
  privateMediaOrigins: AccountDeletionStepState;
  deliveryDerivatives: AccountDeletionStepState;
  dataAccessExportArtifacts: AccountDeletionStepState;
  reviewEvidence: AccountDeletionStepState;
  providerData: AccountDeletionStepState;
  databaseAccount: AccountDeletionStepState;
  durableConfirmation: AccountDeletionStepState;
  mobileAccountData: AccountDeletionStepState;
  mobileAuthentication: AccountDeletionStepState;
};

export type AccountDeletionStage =
  | 'blocked'
  | 'confirmation_required'
  | 'database_deletion_ready'
  | 'local_cleanup_required'
  | 'server_cleanup_required'
  | 'completed';

export type AccountDeletionBlockerCode =
  | 'authentication_required'
  | 'database_deletion_incomplete'
  | 'data_access_export_cleanup_incomplete'
  | 'delivery_cleanup_incomplete'
  | 'durable_confirmation_missing'
  | 'legal_hold_active'
  | 'legal_hold_unknown'
  | 'local_account_cleanup_incomplete'
  | 'local_auth_cleanup_incomplete'
  | 'private_media_cleanup_incomplete'
  | 'provider_disposition_required'
  | 'review_evidence_disposition_required';

export type AccountDeletionEvaluation = {
  version: typeof ACCOUNT_DELETION_PLAN_VERSION;
  stage: AccountDeletionStage;
  blockerCode: AccountDeletionBlockerCode | null;
  databaseDeletionAllowed: boolean;
  serverDeletionComplete: boolean;
  localCleanupRequired: boolean;
};

export type AccountDeletionPlanStep = {
  id: string;
  executor: 'backend' | 'mobile' | 'operator_policy';
  purpose: string;
  dependsOn: readonly string[];
  completionEvidence: string;
  retryContract: string;
  failureContract: string;
  retentionSurfaceIds: readonly string[];
};

export const ACCOUNT_DELETION_PLAN: readonly AccountDeletionPlanStep[] = [
  {
    id: 'authenticate_request',
    executor: 'backend',
    purpose:
      'Verify the active account and current password before destructive work.',
    dependsOn: [],
    completionEvidence:
      'Authenticated user identity and successful password verification.',
    retryContract: 'A rejected password attempt makes no deletion progress.',
    failureContract: 'Fail closed with a bounded authentication error.',
    retentionSurfaceIds: [],
  },
  {
    id: 'check_exceptional_retention',
    executor: 'backend',
    purpose: 'Block destructive cleanup while an active legal hold exists.',
    dependsOn: ['authenticate_request'],
    completionEvidence:
      'No active owner- or asset-scoped legal hold at the evaluation time.',
    retryContract:
      'A later retry may proceed after an authorized hold expires or is released.',
    failureContract: 'Unknown or active hold state blocks deletion.',
    retentionSurfaceIds: [
      'review_evidence_exports',
      'incident_response_copies',
    ],
  },
  {
    id: 'delete_private_media_origins',
    executor: 'backend',
    purpose:
      'Delete quarantine/normalized private media and owner-scoped private Labs source documents before the account row is removed.',
    dependsOn: ['check_exceptional_retention'],
    completionEvidence:
      'All applicable managed-media origins and private Labs objects are absent, with provider deletion and durable cleanup checks completed before database cascade.',
    retryContract:
      'Provider deletion and cleanup operations must be idempotent and restart-safe; repeated deletion of an already-absent private Labs object is treated as complete by the storage boundary.',
    failureContract:
      'Unavailable required private storage, unknown owner object inventory, or deletion failure keeps the account row intact.',
    retentionSurfaceIds: [
      'private_media_quarantine',
      'private_media_normalized_masters',
      'private_laboratory_documents',
    ],
  },
  {
    id: 'delete_delivery_derivatives',
    executor: 'backend',
    purpose:
      'Delete approved public delivery derivatives before account deletion completes.',
    dependsOn: ['check_exceptional_retention'],
    completionEvidence:
      'Delivery-prefix deletion succeeds and durable cleanup state is recorded.',
    retryContract:
      'Prefix deletion and cleanup-state transitions must tolerate replay.',
    failureContract:
      'Unavailable delivery storage or deletion failure blocks database deletion.',
    retentionSurfaceIds: ['media_delivery_derivatives'],
  },
  {
    id: 'delete_data_access_export_artifacts',
    executor: 'backend',
    purpose:
      'Delete all private data-access export objects before account-owned export metadata can cascade with the account row.',
    dependsOn: ['check_exceptional_retention'],
    completionEvidence:
      'Every owner-scoped export object is confirmed deleted or no export object exists; durable cleanup state is recorded before database account deletion.',
    retryContract:
      'Private export object deletion and cleanup-state transitions must be idempotent, bounded and restart-safe.',
    failureContract:
      'Unknown inventory, unavailable private storage or object deletion failure blocks database account deletion so object keys are not orphaned by metadata cascade.',
    retentionSurfaceIds: ['data_access_export_artifacts'],
  },
  {
    id: 'resolve_external_provider_disposition',
    executor: 'operator_policy',
    purpose:
      'Prove deletion, non-retention, or an authorized bounded exception for provider data.',
    dependsOn: ['authenticate_request'],
    completionEvidence:
      'Provider-specific deletion/expiry evidence or explicit not-applicable status.',
    retryContract:
      'Unknown provider state remains retryable but cannot be treated as complete.',
    failureContract:
      'Unselected or unverifiable provider retention fails closed.',
    retentionSurfaceIds: [
      'email_delivery_metadata',
      'model_provider_requests',
      'content_moderation_provider_requests',
      'media_classifier_provider_requests',
      'media_ocr_provider_requests',
    ],
  },
  {
    id: 'resolve_review_evidence_disposition',
    executor: 'operator_policy',
    purpose:
      'Delete exported evidence bytes or record an authorized bounded retention exception.',
    dependsOn: ['check_exceptional_retention'],
    completionEvidence:
      'Destination deletion evidence, not-applicable status, or bounded exception.',
    retryContract:
      'Unknown destination state remains incomplete across retries.',
    failureContract:
      'Database cascade alone cannot claim external export deletion.',
    retentionSurfaceIds: ['review_evidence_exports'],
  },
  {
    id: 'delete_database_account',
    executor: 'backend',
    purpose:
      'Delete the authenticated user and cascade account-owned PostgreSQL rows.',
    dependsOn: [
      'delete_private_media_origins',
      'delete_delivery_derivatives',
      'delete_data_access_export_artifacts',
      'resolve_external_provider_disposition',
      'resolve_review_evidence_disposition',
    ],
    completionEvidence:
      'The user row no longer exists and the transaction commits.',
    retryContract:
      'A repeated request must not create a second destructive effect.',
    failureContract:
      'Database failure cannot be reported as completed deletion.',
    retentionSurfaceIds: ['database_backups'],
  },
  {
    id: 'confirm_server_outcome',
    executor: 'backend',
    purpose:
      'Provide a durable, privacy-safe confirmation after uncertain network outcomes.',
    dependsOn: ['delete_database_account'],
    completionEvidence:
      'A restart-safe receipt proves completed, blocked, or pending state.',
    retryContract:
      'The same opaque request identity returns the same terminal result.',
    failureContract:
      'A lost HTTP response without a durable receipt remains confirmation-required.',
    retentionSurfaceIds: [],
  },
  {
    id: 'delete_mobile_account_data',
    executor: 'mobile',
    purpose:
      'Remove account-linked AsyncStorage data after authoritative server confirmation.',
    dependsOn: ['confirm_server_outcome'],
    completionEvidence:
      'All inventoried static and user-scoped keys are removed.',
    retryContract:
      'A durable cleanup marker resumes interrupted deletion after restart.',
    failureContract:
      'Partial cleanup retains the marker and cannot be reported as complete.',
    retentionSurfaceIds: [],
  },
  {
    id: 'delete_mobile_authentication',
    executor: 'mobile',
    purpose: 'Remove cached session metadata and native access/refresh tokens.',
    dependsOn: ['confirm_server_outcome'],
    completionEvidence:
      'AsyncStorage session metadata and SecureStore tokens are absent.',
    retryContract: 'Authentication cleanup is safe to repeat.',
    failureContract:
      'The cleanup marker remains until account data and auth cleanup both finish.',
    retentionSurfaceIds: [],
  },
];

export const ACCOUNT_DELETION_RETENTION_RELATIONSHIPS: readonly AccountDeletionRelationship[] =
  ['account_scoped_cleanup_required', 'exceptional_retention_review_required'];

const isComplete = (state: AccountDeletionStepState): boolean =>
  state === 'completed' || state === 'not_applicable';

export const evaluateAccountDeletion = (
  evidence: AccountDeletionEvidence,
): AccountDeletionEvaluation => {
  const base = {
    version: ACCOUNT_DELETION_PLAN_VERSION,
    databaseDeletionAllowed: false,
    serverDeletionComplete: evidence.databaseAccount === 'completed',
    localCleanupRequired: evidence.databaseAccount === 'completed',
  } as const;

  if (evidence.authentication !== 'completed') {
    return {
      ...base,
      stage: 'blocked',
      blockerCode: 'authentication_required',
    };
  }
  if (evidence.legalHold === 'active') {
    return { ...base, stage: 'blocked', blockerCode: 'legal_hold_active' };
  }
  if (evidence.legalHold === 'unknown') {
    return { ...base, stage: 'blocked', blockerCode: 'legal_hold_unknown' };
  }
  if (!isComplete(evidence.privateMediaOrigins)) {
    return {
      ...base,
      stage: 'server_cleanup_required',
      blockerCode: 'private_media_cleanup_incomplete',
    };
  }
  if (!isComplete(evidence.deliveryDerivatives)) {
    return {
      ...base,
      stage: 'server_cleanup_required',
      blockerCode: 'delivery_cleanup_incomplete',
    };
  }
  if (!isComplete(evidence.dataAccessExportArtifacts)) {
    return {
      ...base,
      stage: 'server_cleanup_required',
      blockerCode: 'data_access_export_cleanup_incomplete',
    };
  }
  if (!isComplete(evidence.reviewEvidence)) {
    return {
      ...base,
      stage: 'server_cleanup_required',
      blockerCode: 'review_evidence_disposition_required',
    };
  }
  if (!isComplete(evidence.providerData)) {
    return {
      ...base,
      stage: 'server_cleanup_required',
      blockerCode: 'provider_disposition_required',
    };
  }

  if (evidence.databaseAccount !== 'completed') {
    return {
      ...base,
      stage: 'database_deletion_ready',
      blockerCode: 'database_deletion_incomplete',
      databaseDeletionAllowed: true,
    };
  }
  if (evidence.durableConfirmation !== 'completed') {
    return {
      ...base,
      stage: 'confirmation_required',
      blockerCode: 'durable_confirmation_missing',
    };
  }
  if (evidence.mobileAccountData !== 'completed') {
    return {
      ...base,
      stage: 'local_cleanup_required',
      blockerCode: 'local_account_cleanup_incomplete',
    };
  }
  if (evidence.mobileAuthentication !== 'completed') {
    return {
      ...base,
      stage: 'local_cleanup_required',
      blockerCode: 'local_auth_cleanup_incomplete',
    };
  }

  return {
    version: ACCOUNT_DELETION_PLAN_VERSION,
    stage: 'completed',
    blockerCode: null,
    databaseDeletionAllowed: false,
    serverDeletionComplete: true,
    localCleanupRequired: false,
  };
};

export type AccountDeletionStatusSnapshot = {
  version: typeof ACCOUNT_DELETION_PLAN_VERSION;
  stage: AccountDeletionStage;
  blockerCode: AccountDeletionBlockerCode | null;
  databaseDeletionAllowed: boolean;
  serverDeletionComplete: boolean;
  localCleanupRequired: boolean;
};

export const createAccountDeletionStatusSnapshot = (
  evaluation: AccountDeletionEvaluation,
): AccountDeletionStatusSnapshot => ({
  version: ACCOUNT_DELETION_PLAN_VERSION,
  stage: evaluation.stage,
  blockerCode: evaluation.blockerCode,
  databaseDeletionAllowed: evaluation.databaseDeletionAllowed,
  serverDeletionComplete: evaluation.serverDeletionComplete,
  localCleanupRequired: evaluation.localCleanupRequired,
});
