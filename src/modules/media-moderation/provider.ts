import type {
  MediaClassifierInput,
  MediaClassifierProviderResult,
  MediaOcrInput,
  MediaOcrProviderResult,
} from './contracts.js';

export interface MediaClassifierProvider {
  classifyImage(
    input: MediaClassifierInput,
  ): Promise<MediaClassifierProviderResult>;
}

export interface MediaOcrProvider {
  extractText(input: MediaOcrInput): Promise<MediaOcrProviderResult>;
}

export class UnavailableMediaClassifierProvider implements MediaClassifierProvider {
  async classifyImage(): Promise<MediaClassifierProviderResult> {
    return {
      status: 'unavailable',
      failureCode: 'classifier_unavailable',
      retryable: true,
      latencyMs: 0,
    };
  }
}

export class UnavailableMediaOcrProvider implements MediaOcrProvider {
  async extractText(): Promise<MediaOcrProviderResult> {
    return {
      status: 'unavailable',
      failureCode: 'ocr_unavailable',
      retryable: true,
      latencyMs: 0,
    };
  }
}
