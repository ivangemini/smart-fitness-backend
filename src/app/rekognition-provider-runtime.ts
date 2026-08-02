import type { AppConfig } from '../config/env.js';
import { readAmazonRekognitionRuntimeSettings } from '../config/amazon-rekognition-env.js';
import {
  createAmazonRekognitionClassifierProvider,
  createAmazonRekognitionOcrProvider,
} from '../modules/amazon-rekognition/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import {
  FetchProviderHttpTransport,
  ProviderHttpCircuitBreaker,
  type ProviderHttpTransport,
} from '../modules/provider-http/index.js';

export const AMAZON_REKOGNITION_CIRCUIT_FAILURE_THRESHOLD = 3 as const;
export const AMAZON_REKOGNITION_CIRCUIT_OPEN_MS = 30_000 as const;

export type RekognitionProviderRuntimeOverrides = {
  providerHttpTransport?: ProviderHttpTransport;
};

export type ConfiguredRekognitionProviders = {
  classifierProvider?: MediaClassifierProvider;
  ocrProvider?: MediaOcrProvider;
  classifierConfigured: boolean;
  ocrConfigured: boolean;
};

const selected = (
  provider: Partial<AppConfig>['MEDIA_CLASSIFIER_PROVIDER'],
): boolean => provider === 'amazon_rekognition';

const createCircuitBreaker = (): ProviderHttpCircuitBreaker =>
  new ProviderHttpCircuitBreaker({
    failureThreshold: AMAZON_REKOGNITION_CIRCUIT_FAILURE_THRESHOLD,
    openMs: AMAZON_REKOGNITION_CIRCUIT_OPEN_MS,
  });

export const createConfiguredRekognitionProviders = (
  config: Partial<AppConfig>,
  overrides: RekognitionProviderRuntimeOverrides = {},
): ConfiguredRekognitionProviders => {
  const settings = readAmazonRekognitionRuntimeSettings(config);
  const classifierConfigured =
    selected(config.MEDIA_CLASSIFIER_PROVIDER) && settings !== null;
  const ocrConfigured =
    selected(config.MEDIA_OCR_PROVIDER) && settings !== null;
  if (!settings || (!classifierConfigured && !ocrConfigured)) {
    return { classifierConfigured, ocrConfigured };
  }

  const transport =
    overrides.providerHttpTransport ?? new FetchProviderHttpTransport();
  return {
    classifierConfigured,
    ocrConfigured,
    ...(classifierConfigured
      ? {
          classifierProvider: createAmazonRekognitionClassifierProvider({
            region: settings.region,
            credentials: settings.credentials,
            timeoutMs: config.MEDIA_CLASSIFIER_TIMEOUT_MS ?? 8_000,
            transport,
            circuitBreaker: createCircuitBreaker(),
          }),
        }
      : {}),
    ...(ocrConfigured
      ? {
          ocrProvider: createAmazonRekognitionOcrProvider({
            region: settings.region,
            credentials: settings.credentials,
            timeoutMs: config.MEDIA_OCR_TIMEOUT_MS ?? 8_000,
            transport,
            circuitBreaker: createCircuitBreaker(),
          }),
        }
      : {}),
  };
};
