import type { AppConfig } from '../../../config/env.js';
import { OpenAiCompatibleStructuredModelClient } from './openai-compatible-structured-model-client.js';
import type { StructuredModelClient } from './structured-model-client.js';

type CoachModelConfig = Pick<
  AppConfig,
  | 'COACH_MODEL_ENABLED'
  | 'COACH_MODEL_PROVIDER'
  | 'COACH_MODEL_BASE_URL'
  | 'COACH_MODEL_API_KEY'
  | 'COACH_NUTRITION_MODEL'
  | 'COACH_MODEL_TIMEOUT_MS'
  | 'COACH_MODEL_MAX_OUTPUT_TOKENS'
>;

const requireConfigValue = (value: string | undefined, field: string): string => {
  const normalized = value?.trim();
  if (!normalized) {
    throw new Error(`${field} is required when COACH_MODEL_ENABLED=true`);
  }
  return normalized;
};

export const createConfiguredStructuredModelClient = (
  config: Partial<CoachModelConfig>,
): StructuredModelClient | undefined => {
  if (config.COACH_MODEL_ENABLED !== true) {
    return undefined;
  }

  if ((config.COACH_MODEL_PROVIDER ?? 'openai_compatible') !== 'openai_compatible') {
    throw new Error(`Unsupported COACH_MODEL_PROVIDER: ${String(config.COACH_MODEL_PROVIDER)}`);
  }

  return new OpenAiCompatibleStructuredModelClient({
    baseUrl: requireConfigValue(config.COACH_MODEL_BASE_URL, 'COACH_MODEL_BASE_URL'),
    apiKey: requireConfigValue(config.COACH_MODEL_API_KEY, 'COACH_MODEL_API_KEY'),
    model: requireConfigValue(config.COACH_NUTRITION_MODEL, 'COACH_NUTRITION_MODEL'),
    timeoutMs: config.COACH_MODEL_TIMEOUT_MS ?? 20_000,
    maxOutputTokens: config.COACH_MODEL_MAX_OUTPUT_TOKENS ?? 1_200,
  });
};
