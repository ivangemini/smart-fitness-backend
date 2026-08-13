import type {
  LabDocumentExtractionProvider,
  LabDocumentExtractionRequest,
  LabDocumentExtractionResponse,
} from './contracts.js';

export type DeterministicLabExtractionResolver = (
  request: LabDocumentExtractionRequest,
) => LabDocumentExtractionResponse | Promise<LabDocumentExtractionResponse>;

/**
 * Explicit test/development seam. It never inspects storage, credentials, or network state.
 * Production composition must inject a real provider separately.
 */
export class DeterministicLabDocumentExtractionProvider
  implements LabDocumentExtractionProvider
{
  constructor(private readonly resolve: DeterministicLabExtractionResolver) {}

  async extract(
    request: LabDocumentExtractionRequest,
  ): Promise<LabDocumentExtractionResponse> {
    const response = await this.resolve(request);
    return {
      ...response,
      results: response.results.map((result) => ({
        ...result,
        confidence: { ...result.confidence },
        ...(result.referenceInterval
          ? { referenceInterval: { ...result.referenceInterval } }
          : {}),
      })),
    };
  }
}
