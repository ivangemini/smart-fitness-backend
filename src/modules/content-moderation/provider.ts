import type {
  TextModerationInput,
  TextModerationProviderResult,
} from './contracts.js';

export interface ContentModerationProvider {
  moderateText(
    input: TextModerationInput,
  ): Promise<TextModerationProviderResult>;
}

export class UnavailableContentModerationProvider implements ContentModerationProvider {
  async moderateText(): Promise<TextModerationProviderResult> {
    return {
      status: 'unavailable',
      failureCode: 'provider_unavailable',
      retryable: true,
      latencyMs: 0,
    };
  }
}
