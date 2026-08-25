import { z } from 'zod';

import type { ProviderCapability } from '../capabilities/index.js';

export const WORKER_ORCHESTRATION_SCHEMA_VERSION = 1 as const;
export const WORKER_OPERATION_SCHEMA_VERSION = 1 as const;
export const WORKER_MINIMUM_RESTART_BACKOFF_SECONDS = 30 as const;

export const WORKER_READINESS_STATES = [
  'ready',
  'configuration_required',
  'temporarily_unavailable',
] as const;
export type WorkerReadinessState = (typeof WORKER_READINESS_STATES)[number];

export const WORKER_RETRY_OWNERS = [
  'cleanup_claim_replay',
  'delivery_claim_release',
  'moderation_provider_runner',
  'expired_claim_recovery',
  'upload_expiry_replay',
] as const;
export type WorkerRetryOwner = (typeof WORKER_RETRY_OWNERS)[number];

export const WORKER_LEASE_MODES = ['existing_bounded_lease', 'none'] as const;
export type WorkerLeaseMode = (typeof WORKER_LEASE_MODES)[number];

const workerOperationSchema = z
  .object({
    schemaVersion: z.literal(WORKER_OPERATION_SCHEMA_VERSION),
    sourceSupported: z.literal(true),
    configured: z.boolean(),
    ready: z.boolean(),
    state: z.enum(WORKER_READINESS_STATES),
    activationRequired: z.literal(true),
    retryOwner: z.enum(WORKER_RETRY_OWNERS),
    processFailureAction: z.literal('exit'),
    minimumRestartBackoffSeconds: z.literal(
      WORKER_MINIMUM_RESTART_BACKOFF_SECONDS,
    ),
    leaseMode: z.enum(WORKER_LEASE_MODES),
    heartbeatRequired: z.literal(false),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.ready && !value.configured) {
      context.addIssue({
        code: 'custom',
        path: ['ready'],
        message: 'Ready worker operation must be configured',
      });
    }
    if (value.state !== deriveWorkerReadinessState(value)) {
      context.addIssue({
        code: 'custom',
        path: ['state'],
        message: 'Worker readiness state is inconsistent',
      });
    }
  });
export type WorkerOperationReadiness = z.infer<typeof workerOperationSchema>;

export const workerOrchestrationManifestSchema = z
  .object({
    schemaVersion: z.literal(WORKER_ORCHESTRATION_SCHEMA_VERSION),
    cleanup: workerOperationSchema,
    deliveryProcess: workerOperationSchema,
    deliveryRecovery: workerOperationSchema,
    moderationProcess: workerOperationSchema,
    moderationRecovery: workerOperationSchema,
    uploadExpiry: workerOperationSchema,
  })
  .strict();
export type WorkerOrchestrationManifest = z.infer<
  typeof workerOrchestrationManifestSchema
>;

type ReadinessInput = Pick<WorkerOperationReadiness, 'configured' | 'ready'>;
type ProviderReadiness = Pick<ProviderCapability, 'configured' | 'ready'>;

export type WorkerProviderReadinessSummary = {
  privateObjectStorage: ProviderReadiness;
  immutableMediaDelivery: ProviderReadiness;
  mediaClassifier: ProviderReadiness;
  ocr: ProviderReadiness;
};

export type WorkerOrchestrationOptions = {
  manualReviewEnabled?: boolean;
};

type OperationPolicy = {
  retryOwner: WorkerRetryOwner;
  leaseMode: WorkerLeaseMode;
};

const combineCapabilities = (
  capabilities: ProviderReadiness[],
): ReadinessInput => ({
  configured: capabilities.every((capability) => capability.configured),
  ready: capabilities.every((capability) => capability.ready),
});

export const deriveWorkerReadinessState = (
  input: ReadinessInput,
): WorkerReadinessState => {
  if (!input.configured) return 'configuration_required';
  if (!input.ready) return 'temporarily_unavailable';
  return 'ready';
};

const buildOperation = (
  readiness: ReadinessInput,
  policy: OperationPolicy,
): WorkerOperationReadiness =>
  workerOperationSchema.parse({
    schemaVersion: WORKER_OPERATION_SCHEMA_VERSION,
    sourceSupported: true,
    ...readiness,
    state: deriveWorkerReadinessState(readiness),
    activationRequired: true,
    retryOwner: policy.retryOwner,
    processFailureAction: 'exit',
    minimumRestartBackoffSeconds: WORKER_MINIMUM_RESTART_BACKOFF_SECONDS,
    leaseMode: policy.leaseMode,
    heartbeatRequired: false,
  });

export const buildWorkerOrchestrationManifest = (
  summary: WorkerProviderReadinessSummary,
  options: WorkerOrchestrationOptions = {},
): WorkerOrchestrationManifest => {
  const storage = summary.privateObjectStorage;
  const delivery = summary.immutableMediaDelivery;
  const classifier = summary.mediaClassifier;
  const ocr = summary.ocr;
  const storageAndDelivery = combineCapabilities([storage, delivery]);
  const moderationProviders = options.manualReviewEnabled
    ? { configured: storage.configured, ready: storage.ready }
    : combineCapabilities([storage, classifier, ocr]);

  return workerOrchestrationManifestSchema.parse({
    schemaVersion: WORKER_ORCHESTRATION_SCHEMA_VERSION,
    cleanup: buildOperation(storageAndDelivery, {
      retryOwner: 'cleanup_claim_replay',
      leaseMode: 'existing_bounded_lease',
    }),
    deliveryProcess: buildOperation(storageAndDelivery, {
      retryOwner: 'delivery_claim_release',
      leaseMode: 'existing_bounded_lease',
    }),
    deliveryRecovery: buildOperation(storageAndDelivery, {
      retryOwner: 'expired_claim_recovery',
      leaseMode: 'none',
    }),
    moderationProcess: buildOperation(moderationProviders, {
      retryOwner: 'moderation_provider_runner',
      leaseMode: 'existing_bounded_lease',
    }),
    moderationRecovery: buildOperation(moderationProviders, {
      retryOwner: 'expired_claim_recovery',
      leaseMode: 'none',
    }),
    uploadExpiry: buildOperation(
      {
        configured: storage.configured,
        ready: storage.ready,
      },
      {
        retryOwner: 'upload_expiry_replay',
        leaseMode: 'none',
      },
    ),
  });
};
