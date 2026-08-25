import { pathToFileURL } from 'node:url';

import sharp from 'sharp';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv, type AppConfig } from '../config/env.js';
import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaClassifierProvider,
  type MediaOcrProvider,
} from '../modules/media-moderation/index.js';

const FIXTURE_WIDTH = 80;
const FIXTURE_HEIGHT = 80;

export const OPENAI_COMPATIBLE_MEDIA_SMOKE_SCHEMA_VERSION = 1 as const;

export type OpenAiCompatibleMediaSmokeFailureStage =
  'configuration' | 'fixture' | 'classifier' | 'ocr';

export type OpenAiCompatibleMediaSmokeEvidence = {
  schemaVersion: typeof OPENAI_COMPATIBLE_MEDIA_SMOKE_SCHEMA_VERSION;
  feature: 'openai_compatible_media';
  configured: boolean;
  classifier: boolean;
  ocr: boolean;
  ready: boolean;
  failureStage?: OpenAiCompatibleMediaSmokeFailureStage;
};

export type OpenAiCompatibleMediaSmokeDependencies = {
  config?: Partial<AppConfig>;
  classifierProvider?: MediaClassifierProvider;
  ocrProvider?: MediaOcrProvider;
  createFixture?: () => Promise<Buffer>;
};

const createSyntheticFixture = async (): Promise<Buffer> =>
  sharp({
    create: {
      width: FIXTURE_WIDTH,
      height: FIXTURE_HEIGHT,
      channels: 3,
      background: { r: 245, g: 245, b: 245 },
    },
  })
    .jpeg({ quality: 80 })
    .toBuffer();

export const runOpenAiCompatibleMediaSmoke = async (
  dependencies: OpenAiCompatibleMediaSmokeDependencies = {},
): Promise<OpenAiCompatibleMediaSmokeEvidence> => {
  const evidence: OpenAiCompatibleMediaSmokeEvidence = {
    schemaVersion: OPENAI_COMPATIBLE_MEDIA_SMOKE_SCHEMA_VERSION,
    feature: 'openai_compatible_media',
    configured: false,
    classifier: false,
    ocr: false,
    ready: false,
  };

  let classifierProvider = dependencies.classifierProvider;
  let ocrProvider = dependencies.ocrProvider;
  if (!classifierProvider || !ocrProvider) {
    try {
      const config = dependencies.config ?? loadEnv();
      const runtime = createProviderRuntime(config);
      if (
        config.MEDIA_CLASSIFIER_PROVIDER !== 'openai_compatible' ||
        config.MEDIA_OCR_PROVIDER !== 'openai_compatible' ||
        !runtime.configurationSummary.mediaClassifier.ready ||
        !runtime.configurationSummary.ocr.ready
      ) {
        evidence.failureStage = 'configuration';
        return evidence;
      }
      classifierProvider = runtime.mediaClassifierProvider;
      ocrProvider = runtime.mediaOcrProvider;
    } catch {
      evidence.failureStage = 'configuration';
      return evidence;
    }
  }
  if (!classifierProvider || !ocrProvider) {
    evidence.failureStage = 'configuration';
    return evidence;
  }
  evidence.configured = true;

  let image: Buffer;
  try {
    image = await (dependencies.createFixture ?? createSyntheticFixture)();
  } catch {
    evidence.failureStage = 'fixture';
    return evidence;
  }

  const classifierResult = await classifierProvider.classifyImage({
    schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
    parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
    policyVersion: MEDIA_MODERATION_POLICY_VERSION,
    assetType: 'story_image',
    image,
    mimeType: 'image/jpeg',
    width: FIXTURE_WIDTH,
    height: FIXTURE_HEIGHT,
    attempt: 1,
  });
  if (classifierResult.status !== 'completed') {
    evidence.failureStage = 'classifier';
    return evidence;
  }
  evidence.classifier = true;

  const ocrResult = await ocrProvider.extractText({
    schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
    parserVersion: MEDIA_OCR_PARSER_VERSION,
    image,
    mimeType: 'image/jpeg',
    width: FIXTURE_WIDTH,
    height: FIXTURE_HEIGHT,
    attempt: 1,
  });
  if (ocrResult.status !== 'completed') {
    evidence.failureStage = 'ocr';
    return evidence;
  }
  evidence.ocr = true;
  evidence.ready = true;
  return evidence;
};

const main = async (): Promise<void> => {
  const evidence = await runOpenAiCompatibleMediaSmoke();
  process.stdout.write(`${JSON.stringify(evidence)}\n`);
  process.exitCode = evidence.ready ? 0 : 1;
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
