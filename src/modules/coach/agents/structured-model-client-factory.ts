import type { AppConfig } from '../../../config/env.js';
import { OpenAiCompatibleStructuredModelClient } from './openai-compatible-structured-model-client.js';
import type {
  StructuredModelClient,
  StructuredModelProfile,
} from './structured-model-client.js';

type CoachModelConfig = Pick<
  AppConfig,
  | 'COACH_MODEL_ENABLED'
  | 'COACH_MODEL_PROVIDER'
  | 'COACH_MODEL_BASE_URL'
  | 'COACH_MODEL_API_KEY'
  | 'COACH_MODEL_DEFAULT_MODEL'
  | 'COACH_NUTRITION_MODEL'
  | 'COACH_STRENGTH_MODEL'
  | 'COACH_COMBINED_MODEL'
  | 'COACH_MODEL_TIMEOUT_MS'
  | 'COACH_MODEL_MAX_OUTPUT_TOKENS'
>;

const requireConfigValue = (
  value: string | undefined,
  field: string,
): string => {
  const normalized = value?.trim();
  if (!normalized) {
    throw new Error(`${field} is required when COACH_MODEL_ENABLED=true`);
  }
  return normalized;
};

export const resolveConfiguredCoachModel = (
  config: Partial<CoachModelConfig>,
  profile?: StructuredModelProfile,
): string => {
  const override =
    profile === 'nutrition'
      ? config.COACH_NUTRITION_MODEL
      : profile === 'strength'
        ? config.COACH_STRENGTH_MODEL
        : profile === 'combined'
          ? config.COACH_COMBINED_MODEL
          : undefined;

  return (
    override?.trim() ||
    requireConfigValue(
      config.COACH_MODEL_DEFAULT_MODEL,
      'COACH_MODEL_DEFAULT_MODEL',
    )
  );
};

export const createConfiguredStructuredModelClient = (
  config: Partial<CoachModelConfig>,
): StructuredModelClient | undefined => {
  if (config.COACH_MODEL_ENABLED !== true) {
    return undefined;
  }

  if (
    (config.COACH_MODEL_PROVIDER ?? 'openai_compatible') !== 'openai_compatible'
  ) {
    throw new Error(
      `Unsupported COACH_MODEL_PROVIDER: ${String(config.COACH_MODEL_PROVIDER)}`,
    );
  }

  requireConfigValue(
    config.COACH_MODEL_DEFAULT_MODEL,
    'COACH_MODEL_DEFAULT_MODEL',
  );

  return new OpenAiCompatibleStructuredModelClient({
    baseUrl: requireConfigValue(
      config.COACH_MODEL_BASE_URL,
      'COACH_MODEL_BASE_URL',
    ),
    apiKey: requireConfigValue(
      config.COACH_MODEL_API_KEY,
      'COACH_MODEL_API_KEY',
    ),
    model: (request) =>
      resolveConfiguredCoachModel(config, request.modelProfile),
    timeoutMs: config.COACH_MODEL_TIMEOUT_MS ?? 20_000,
    maxOutputTokens: config.COACH_MODEL_MAX_OUTPUT_TOKENS ?? 1_200,
  });
};
