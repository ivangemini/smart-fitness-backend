import { describe, expect, it, vi } from 'vitest';

import { GeminiLabDocumentExtractionProvider } from './gemini-extraction-provider.js';

const extractedResults = [
  {
    sourceLabel: 'Glucose',
    sourceValue: 5.1,
    sourceUnit: 'mmol/L',
    sourceReferenceText: '3.9-5.5',
    referenceInterval: {
      low: 3.9,
      high: 5.5,
      unit: 'mmol/L',
      source: 'laboratory_report',
    },
    confidence: {
      marker: 0.99,
      value: 0.98,
      unit: 0.99,
      referenceInterval: 0.95,
    },
  },
];

const interactionEnvelope = (text: string) => ({
  status: 'completed',
  steps: [
    {
      type: 'model_output',
      content: [{ type: 'text', text }],
    },
  ],
});

describe('GeminiLabDocumentExtractionProvider', () => {
  it('sends document bytes through the Gemini Interactions API and returns bounded structured rows', async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as {
          model: string;
          input: Array<Record<string, unknown>>;
        };
        expect(body.model).toBe('gemini-labs-model');
        expect(body.input[1]).toMatchObject({
          type: 'document',
          mime_type: 'application/pdf',
          data: Buffer.from('pdf-bytes').toString('base64'),
        });
        expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(
          'secret-key',
        );
        return new Response(
          JSON.stringify(
            interactionEnvelope(JSON.stringify({ results: extractedResults })),
          ),
          { status: 200 },
        );
      },
    );

    const provider = new GeminiLabDocumentExtractionProvider({
      apiKey: 'secret-key',
      model: 'gemini-labs-model',
      fetchImpl,
    });

    await expect(
      provider.extract({
        documentId: 'document-1',
        mediaType: 'application/pdf',
        bytes: Buffer.from('pdf-bytes'),
      }),
    ).resolves.toEqual({ provider: 'gemini', results: extractedResults });
  });

  it('uses image input for supported image media', async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as {
          input: Array<Record<string, unknown>>;
        };
        expect(body.input[1]).toMatchObject({
          type: 'image',
          mime_type: 'image/png',
        });
        return new Response(
          JSON.stringify(interactionEnvelope('{"results":[]}')),
          { status: 200 },
        );
      },
    );
    const provider = new GeminiLabDocumentExtractionProvider({
      apiKey: 'secret-key',
      model: 'gemini-labs-model',
      fetchImpl,
    });
    await provider.extract({
      documentId: 'document-2',
      mediaType: 'image/png',
      bytes: Buffer.from('png'),
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('rejects malformed structured output', async () => {
    const provider = new GeminiLabDocumentExtractionProvider({
      apiKey: 'secret-key',
      model: 'gemini-labs-model',
      fetchImpl: async () =>
        new Response(
          JSON.stringify(
            interactionEnvelope('{"results":[{"sourceLabel":"x"}]}'),
          ),
          { status: 200 },
        ),
    });
    await expect(
      provider.extract({
        documentId: 'document-3',
        mediaType: 'image/jpeg',
        bytes: Buffer.from('jpeg'),
      }),
    ).rejects.toThrow();
  });

  it('rejects incomplete interaction responses', async () => {
    const provider = new GeminiLabDocumentExtractionProvider({
      apiKey: 'secret-key',
      model: 'gemini-labs-model',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: 'incomplete',
            steps: [
              {
                type: 'model_output',
                content: [{ type: 'text', text: '{"results":[]}' }],
              },
            ],
          }),
          { status: 200 },
        ),
    });
    await expect(
      provider.extract({
        documentId: 'document-4',
        mediaType: 'image/jpeg',
        bytes: Buffer.from('jpeg'),
      }),
    ).rejects.toThrow('LAB_GEMINI_RESPONSE_INVALID');
  });

  it('does not include provider response bodies in HTTP errors', async () => {
    const provider = new GeminiLabDocumentExtractionProvider({
      apiKey: 'secret-key',
      model: 'gemini-labs-model',
      fetchImpl: async () =>
        new Response('sensitive provider body', { status: 429 }),
    });
    await expect(
      provider.extract({
        documentId: 'document-5',
        mediaType: 'image/jpeg',
        bytes: Buffer.from('jpeg'),
      }),
    ).rejects.toThrow('LAB_GEMINI_HTTP_429');
  });
});
