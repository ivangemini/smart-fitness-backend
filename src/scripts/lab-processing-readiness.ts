import { pathToFileURL } from 'node:url';

import { readLabProcessingConfig } from '../config/labs-processing-env.js';
import { loadEnv } from '../config/env.js';
import { createConfiguredLabExtractionProvider } from '../app/lab-extraction-runtime.js';
import { createProviderRuntime } from '../app/provider-runtime.js';

export const LAB_PROCESSING_READINESS_SCHEMA_VERSION = 1 as const;

export type LabProcessingReadinessManifest = {
  schemaVersion: typeof LAB_PROCESSING_READINESS_SCHEMA_VERSION;
  feature: 'labs_processing';
  enabled: boolean;
  storageReady: boolean;
  extractionReady: boolean;
  interpretationEnabled: boolean;
  ready: boolean;
};

export const buildLabProcessingReadinessManifest = (
  env: NodeJS.ProcessEnv = process.env,
): LabProcessingReadinessManifest => {
  const appConfig = loadEnv(env);
  const processingConfig = readLabProcessingConfig(env);
  const providerRuntime = createProviderRuntime(appConfig);
  const extractionProvider = createConfiguredLabExtractionProvider({
    config: processingConfig,
  });
  const storageReady = providerRuntime.objectStorageProvider !== undefined;
  const extractionReady = extractionProvider !== undefined;
  return {
    schemaVersion: LAB_PROCESSING_READINESS_SCHEMA_VERSION,
    feature: 'labs_processing',
    enabled: processingConfig.LAB_PROCESSING_ENABLED,
    storageReady,
    extractionReady,
    interpretationEnabled: appConfig.LAB_INTERPRETATION_ENABLED === true,
    ready:
      processingConfig.LAB_PROCESSING_ENABLED &&
      storageReady &&
      extractionReady,
  };
};

const main = (): void => {
  try {
    process.stdout.write(
      `${JSON.stringify(buildLabProcessingReadinessManifest())}\n`,
    );
  } catch {
    process.stderr.write(
      `${JSON.stringify({
        schemaVersion: LAB_PROCESSING_READINESS_SCHEMA_VERSION,
        feature: 'labs_processing',
        ready: false,
        code: 'not_ready',
      })}\n`,
    );
    process.exitCode = 69;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  main();
}
