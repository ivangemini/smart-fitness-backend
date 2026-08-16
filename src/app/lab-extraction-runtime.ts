import type { LabProcessingConfig } from '../config/labs-processing-env.js';
import {
  GeminiLabDocumentExtractionProvider,
  type LabDocumentExtractionProvider,
} from '../modules/labs/index.js';

export type CreateConfiguredLabExtractionProviderOptions = {
  config: LabProcessingConfig;
  providerOverride?: LabDocumentExtractionProvider;
  fetchImpl?: typeof fetch;
};

export const createConfiguredLabExtractionProvider = (
  options: CreateConfiguredLabExtractionProviderOptions,
): LabDocumentExtractionProvider | undefined => {
  if (options.providerOverride) return options.providerOverride;
  if (!options.config.LAB_PROCESSING_ENABLED) return undefined;
  if (options.config.LAB_EXTRACTION_PROVIDER !== 'gemini') {
    throw new Error('Unsupported Labs extraction provider');
  }

  return new GeminiLabDocumentExtractionProvider({
    apiKey: options.config.LAB_GEMINI_API_KEY ?? '',
    model: options.config.LAB_GEMINI_MODEL ?? '',
    baseUrl: options.config.LAB_GEMINI_BASE_URL,
    timeoutMs: options.config.LAB_GEMINI_TIMEOUT_MS,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
};
