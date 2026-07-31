import type { AppConfig } from '../../config/env.js';
import { OpenAiCompatibleContentModerationProvider } from './openai-compatible-provider.js';
import type { ContentModerationProvider } from './provider.js';

export const createConfiguredContentModerationProvider = (
  config: Partial<AppConfig>,
): ContentModerationProvider | undefined => {
  const baseUrl = config.SOCIAL_CONTENT_MODERATION_BASE_URL?.trim();
  const apiKey = config.SOCIAL_CONTENT_MODERATION_API_KEY?.trim();
  const model = config.SOCIAL_CONTENT_MODERATION_MODEL?.trim();
  if (!baseUrl || !apiKey || !model) return undefined;

  return new OpenAiCompatibleContentModerationProvider({
    baseUrl,
    apiKey,
    model,
    timeoutMs: config.SOCIAL_CONTENT_MODERATION_TIMEOUT_MS ?? 8_000,
  });
};
