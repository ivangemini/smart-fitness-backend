import { pathToFileURL } from 'node:url';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv } from '../config/env.js';
import {
  buildWorkerOrchestrationManifest,
  WORKER_ORCHESTRATION_SCHEMA_VERSION,
  type WorkerOrchestrationManifest,
} from '../modules/worker-runtime/index.js';

export const SOCIAL_MEDIA_WORKER_READINESS_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  configurationInvalid: 69,
  notReady: 75,
} as const;

type SocialMediaWorkerReadinessErrorKind =
  'invalid_arguments' | 'configuration_invalid';

export class SocialMediaWorkerReadinessError extends Error {
  constructor(readonly kind: SocialMediaWorkerReadinessErrorKind) {
    super('Social media worker readiness could not be evaluated');
    this.name = 'SocialMediaWorkerReadinessError';
  }
}

export const runSocialMediaWorkerReadiness = (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): WorkerOrchestrationManifest => {
  if (args.length !== 0) {
    throw new SocialMediaWorkerReadinessError('invalid_arguments');
  }
  try {
    const config = loadEnv(env);
    return buildWorkerOrchestrationManifest(
      createProviderRuntime(config).configurationSummary,
      { manualReviewEnabled: config.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED },
    );
  } catch (error) {
    if (error instanceof SocialMediaWorkerReadinessError) throw error;
    throw new SocialMediaWorkerReadinessError('configuration_invalid');
  }
};

export const isSocialMediaWorkerReadinessReady = (
  manifest: WorkerOrchestrationManifest,
): boolean =>
  manifest.cleanup.ready &&
  manifest.deliveryProcess.ready &&
  manifest.deliveryRecovery.ready &&
  manifest.moderationProcess.ready &&
  manifest.moderationRecovery.ready &&
  manifest.uploadExpiry.ready;

const writeJson = (stream: NodeJS.WriteStream, value: unknown): void => {
  stream.write(`${JSON.stringify(value)}\n`);
};

const main = (): void => {
  try {
    const manifest = runSocialMediaWorkerReadiness(
      process.argv.slice(2),
      process.env,
    );
    writeJson(process.stdout, manifest);
    process.exitCode = isSocialMediaWorkerReadinessReady(manifest)
      ? SOCIAL_MEDIA_WORKER_READINESS_EXIT_CODES.success
      : SOCIAL_MEDIA_WORKER_READINESS_EXIT_CODES.notReady;
  } catch (error) {
    const kind =
      error instanceof SocialMediaWorkerReadinessError
        ? error.kind
        : 'configuration_invalid';
    writeJson(process.stderr, {
      schemaVersion: WORKER_ORCHESTRATION_SCHEMA_VERSION,
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? SOCIAL_MEDIA_WORKER_READINESS_EXIT_CODES.invalidArguments
        : SOCIAL_MEDIA_WORKER_READINESS_EXIT_CODES.configurationInvalid;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  main();
}
