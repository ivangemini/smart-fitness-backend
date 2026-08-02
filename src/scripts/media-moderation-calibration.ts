import { pathToFileURL } from 'node:url';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv, type AppConfig } from '../config/env.js';
import {
  createConfiguredContentModerationProvider,
  type ContentModerationProvider,
} from '../modules/content-moderation/index.js';
import {
  executeMediaCalibrationCli,
  loadMediaCalibrationCorpus,
  moderateCalibrationOcrText,
  renderMediaCalibrationProcessResult,
  writeMediaCalibrationReports,
  type MediaCalibrationProcessResult,
} from '../modules/media-calibration/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';

export type MediaModerationCalibrationRuntime = {
  classifier?: MediaClassifierProvider;
  ocr?: MediaOcrProvider;
  contentModerationProvider?: ContentModerationProvider;
  config: Partial<AppConfig>;
};

export type MediaModerationCalibrationOverrides = {
  createRuntime?(config: AppConfig): MediaModerationCalibrationRuntime;
  signal?: AbortSignal;
};

const createDefaultRuntime = (
  config: AppConfig,
): MediaModerationCalibrationRuntime => {
  const providers = createProviderRuntime(config);
  return {
    config,
    ...(providers.configurationSummary.mediaClassifier.ready
      ? { classifier: providers.mediaClassifierProvider }
      : {}),
    ...(providers.configurationSummary.ocr.ready
      ? { ocr: providers.mediaOcrProvider }
      : {}),
    ...(createConfiguredContentModerationProvider(config)
      ? {
          contentModerationProvider:
            createConfiguredContentModerationProvider(config),
        }
      : {}),
  };
};

const unavailableResult = (): {
  exitCode: number;
  result: MediaCalibrationProcessResult;
} => ({
  exitCode: 3,
  result: {
    schemaVersion: 1,
    outcome: 'unavailable',
    caseCount: 0,
    processedCount: 0,
    undeterminedCount: 0,
    mismatchedCount: 0,
  },
});

export const runMediaModerationCalibration = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  overrides: MediaModerationCalibrationOverrides = {},
): Promise<{
  exitCode: number;
  result: MediaCalibrationProcessResult;
}> => {
  let config: AppConfig;
  try {
    config = loadEnv(env);
  } catch {
    return unavailableResult();
  }

  let runtime: MediaModerationCalibrationRuntime;
  try {
    runtime = (overrides.createRuntime ?? createDefaultRuntime)(config);
  } catch {
    return unavailableResult();
  }

  return executeMediaCalibrationCli(args, {
    ...(runtime.classifier ? { classifier: runtime.classifier } : {}),
    ...(runtime.ocr ? { ocr: runtime.ocr } : {}),
    loadCorpus: loadMediaCalibrationCorpus,
    moderateOcrText: (text) =>
      moderateCalibrationOcrText(text, {
        enforcementEnabled:
          runtime.config.SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED === true,
        maxAttempts:
          runtime.config.SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS ?? 2,
        ...(runtime.contentModerationProvider
          ? { provider: runtime.contentModerationProvider }
          : {}),
      }),
    writeReports: writeMediaCalibrationReports,
    runnerOptions: {
      classifier: {
        maxAttempts: runtime.config.MEDIA_CLASSIFIER_MAX_ATTEMPTS ?? 2,
        timeoutMs: runtime.config.MEDIA_CLASSIFIER_TIMEOUT_MS ?? 8_000,
      },
      ocr: {
        maxAttempts: runtime.config.MEDIA_OCR_MAX_ATTEMPTS ?? 2,
        timeoutMs: runtime.config.MEDIA_OCR_TIMEOUT_MS ?? 8_000,
      },
      ...(overrides.signal ? { signal: overrides.signal } : {}),
    },
  });
};

const main = async (): Promise<void> => {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    const outcome = await runMediaModerationCalibration(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    const stream = outcome.exitCode === 0 ? process.stdout : process.stderr;
    stream.write(renderMediaCalibrationProcessResult(outcome.result));
    process.exitCode = outcome.exitCode;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
