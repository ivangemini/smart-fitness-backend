import { pathToFileURL } from 'node:url';

import { readPushDeliveryEnvironmentReadiness } from '../config/push-delivery-env.js';

export const PUSH_DELIVERY_READINESS_SCHEMA_VERSION = 1 as const;
export const PUSH_DELIVERY_READINESS_EXIT_CODES = {
  success: 0,
  notReady: 69,
  failed: 70,
} as const;

export type PushDeliveryReadinessManifest = ReturnType<
  typeof readPushDeliveryEnvironmentReadiness
> & {
  readinessSchemaVersion: typeof PUSH_DELIVERY_READINESS_SCHEMA_VERSION;
  capability: 'push_delivery';
};

export const runPushDeliveryReadiness = (
  env: Record<string, string | undefined> = process.env,
): PushDeliveryReadinessManifest => ({
  readinessSchemaVersion: PUSH_DELIVERY_READINESS_SCHEMA_VERSION,
  capability: 'push_delivery',
  ...readPushDeliveryEnvironmentReadiness(env),
});

const writeJson = (stream: NodeJS.WriteStream, value: unknown): void => {
  stream.write(`${JSON.stringify(value)}\n`);
};

const main = (): void => {
  try {
    const manifest = runPushDeliveryReadiness();
    writeJson(process.stdout, manifest);
    process.exitCode = manifest.providerConfigurationReady
      ? PUSH_DELIVERY_READINESS_EXIT_CODES.success
      : PUSH_DELIVERY_READINESS_EXIT_CODES.notReady;
  } catch {
    writeJson(process.stderr, {
      readinessSchemaVersion: PUSH_DELIVERY_READINESS_SCHEMA_VERSION,
      capability: 'push_delivery',
      status: 'failed',
      code: 'invalid_configuration',
    });
    process.exitCode = PUSH_DELIVERY_READINESS_EXIT_CODES.failed;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  main();
}
