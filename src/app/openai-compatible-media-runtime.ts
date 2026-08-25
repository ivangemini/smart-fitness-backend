import type { AppConfig } from '../config/env.js';
import {
  createOpenAiCompatibleMediaProviders,
  type MediaClassifierProvider,
  type MediaOcrProvider,
} from '../modules/media-moderation/index.js';

export type ConfiguredOpenAiCompatibleMediaProviders = {
  classifierConfigured: boolean;
  ocrConfigured: boolean;
  classifierProvider?: MediaClassifierProvider;
  ocrProvider?: MediaOcrProvider;
};

const hasText = (value: string | undefined): value is string =>
  Boolean(value?.trim());

export const createConfiguredOpenAiCompatibleMediaProviders = (
  config: Partial<AppConfig>,
): ConfiguredOpenAiCompatibleMediaProviders => {
  const classifierSelected =
    config.MEDIA_CLASSIFIER_PROVIDER === 'openai_compatible';
  const ocrSelected = config.MEDIA_OCR_PROVIDER === 'openai_compatible';
  if (!classifierSelected && !ocrSelected) {
    return { classifierConfigured: false, ocrConfigured: false };
  }

  const baseUrl = config.SOCIAL_CONTENT_MODERATION_BASE_URL;
  const apiKey = config.SOCIAL_CONTENT_MODERATION_API_KEY;
  const model = config.SOCIAL_CONTENT_MODERATION_MODEL;
  const sharedConfigured =
    hasText(baseUrl) && hasText(apiKey) && hasText(model);

  if (!sharedConfigured) {
    return {
      classifierConfigured: false,
      ocrConfigured: false,
    };
  }

  try {
    const providers = createOpenAiCompatibleMediaProviders({
      baseUrl,
      apiKey,
      model,
      classifierTimeoutMs: config.MEDIA_CLASSIFIER_TIMEOUT_MS ?? 8_000,
      ocrTimeoutMs: config.MEDIA_OCR_TIMEOUT_MS ?? 8_000,
    });
    return {
      classifierConfigured: classifierSelected,
      ocrConfigured: ocrSelected,
      ...(classifierSelected
        ? { classifierProvider: providers.classifierProvider }
        : {}),
      ...(ocrSelected ? { ocrProvider: providers.ocrProvider } : {}),
    };
  } catch {
    return {
      classifierConfigured: classifierSelected,
      ocrConfigured: ocrSelected,
    };
  }
};
