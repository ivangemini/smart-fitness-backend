import { describe, expect, it } from 'vitest';

import { DeterministicLabDocumentExtractionProvider } from './deterministic-extraction-provider.js';

describe('DeterministicLabDocumentExtractionProvider', () => {
  it('passes source bytes to the resolver and returns an isolated response', async () => {
    const sourceResult = {
      sourceLabel: 'Glucose',
      sourceValue: 5.1,
      sourceUnit: 'mmol/L',
      confidence: { marker: 0.99, value: 0.98, unit: 0.97 },
    };
    const provider = new DeterministicLabDocumentExtractionProvider(
      (request) => {
        expect(request.bytes.toString('utf8')).toBe('fixture');
        return {
          provider: 'deterministic-test',
          results: [sourceResult],
        };
      },
    );

    const response = await provider.extract({
      documentId: 'document-1',
      mediaType: 'image/jpeg',
      bytes: Buffer.from('fixture'),
    });

    expect(response.provider).toBe('deterministic-test');
    expect(response.results).toEqual([sourceResult]);
    expect(response.results[0]).not.toBe(sourceResult);
    expect(response.results[0]?.confidence).not.toBe(sourceResult.confidence);
  });
});
