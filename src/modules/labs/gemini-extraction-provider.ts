import { z } from 'zod';

import type {
  LabDocumentExtractionProvider,
  LabDocumentExtractionRequest,
  LabDocumentExtractionResponse,
} from './contracts.js';

const extractedResultSchema = z
  .object({
    sourceLabel: z.string().trim().min(1).max(256),
    sourceValue: z.number().finite(),
    sourceUnit: z.string().trim().min(1).max(64),
    sourceReferenceText: z.string().trim().min(1).max(512).optional(),
    referenceInterval: z
      .object({
        low: z.number().finite().optional(),
        high: z.number().finite().optional(),
        unit: z.string().trim().min(1).max(64),
        source: z.literal('laboratory_report'),
      })
      .strict()
      .optional(),
    confidence: z
      .object({
        marker: z.number().min(0).max(1),
        value: z.number().min(0).max(1),
        unit: z.number().min(0).max(1),
        referenceInterval: z.number().min(0).max(1).optional(),
      })
      .strict(),
  })
  .strict();

const extractionOutputSchema = z
  .object({
    results: z.array(extractedResultSchema).max(400),
  })
  .strict();

const extractionJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    results: {
      type: 'array',
      maxItems: 400,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sourceLabel: { type: 'string' },
          sourceValue: { type: 'number' },
          sourceUnit: { type: 'string' },
          sourceReferenceText: { type: 'string' },
          referenceInterval: {
            type: 'object',
            additionalProperties: false,
            properties: {
              low: { type: 'number' },
              high: { type: 'number' },
              unit: { type: 'string' },
              source: { type: 'string', enum: ['laboratory_report'] },
            },
            required: ['unit', 'source'],
          },
          confidence: {
            type: 'object',
            additionalProperties: false,
            properties: {
              marker: { type: 'number', minimum: 0, maximum: 1 },
              value: { type: 'number', minimum: 0, maximum: 1 },
              unit: { type: 'number', minimum: 0, maximum: 1 },
              referenceInterval: {
                type: 'number',
                minimum: 0,
                maximum: 1,
              },
            },
            required: ['marker', 'value', 'unit'],
          },
        },
        required: ['sourceLabel', 'sourceValue', 'sourceUnit', 'confidence'],
      },
    },
  },
  required: ['results'],
} as const;

export type GeminiLabExtractionProviderOptions = {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readTextOutput = (value: unknown): string => {
  if (
    !isRecord(value) ||
    value.status !== 'completed' ||
    !Array.isArray(value.steps)
  ) {
    throw new Error('LAB_GEMINI_RESPONSE_INVALID');
  }
  for (
    let stepIndex = value.steps.length - 1;
    stepIndex >= 0;
    stepIndex -= 1
  ) {
    const step = value.steps[stepIndex];
    if (
      !isRecord(step) ||
      step.type !== 'model_output' ||
      !Array.isArray(step.content)
    ) {
      continue;
    }
    for (
      let contentIndex = step.content.length - 1;
      contentIndex >= 0;
      contentIndex -= 1
    ) {
      const content = step.content[contentIndex];
      if (
        isRecord(content) &&
        content.type === 'text' &&
        typeof content.text === 'string'
      ) {
        const text = content.text.trim();
        if (text) return text;
      }
    }
  }
  throw new Error('LAB_GEMINI_RESPONSE_INVALID');
};

const buildPrompt = (): string =>
  [
    'Extract laboratory result rows from this document.',
    'Return only values explicitly visible in the source document.',
    'Do not diagnose, interpret, infer missing values, or convert units.',
    'Preserve the laboratory label and source unit exactly enough for downstream deterministic normalization.',
    'If a reference interval is visibly printed, return it with source="laboratory_report".',
    'Confidence values must reflect extraction certainty from 0 to 1.',
    'Exclude headings, narrative text, patient identifiers, addresses, accession numbers, and other non-result fields.',
  ].join(' ');

export class GeminiLabDocumentExtractionProvider
  implements LabDocumentExtractionProvider
{
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiLabExtractionProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    if (!this.apiKey || !this.model) {
      throw new Error('Gemini Labs extraction requires apiKey and model');
    }
    this.endpoint = `${(
      options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'
    ).replace(/\/+$/, '')}/interactions`;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1) {
      throw new Error(
        'Gemini Labs extraction timeout must be a positive integer',
      );
    }
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async extract(
    request: LabDocumentExtractionRequest,
  ): Promise<LabDocumentExtractionResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          model: this.model,
          input: [
            { type: 'text', text: buildPrompt() },
            {
              type:
                request.mediaType === 'application/pdf' ? 'document' : 'image',
              data: request.bytes.toString('base64'),
              mime_type: request.mediaType,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: extractionJsonSchema,
          },
        }),
        signal: controller.signal,
      });
      const raw = await response.text();
      if (!response.ok) {
        throw new Error(`LAB_GEMINI_HTTP_${response.status}`);
      }

      let envelope: unknown;
      try {
        envelope = JSON.parse(raw) as unknown;
      } catch {
        throw new Error('LAB_GEMINI_RESPONSE_INVALID');
      }
      const text = readTextOutput(envelope);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        throw new Error('LAB_GEMINI_OUTPUT_INVALID');
      }
      const output = extractionOutputSchema.parse(parsed);
      return {
        provider: 'gemini',
        results: output.results,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('LAB_GEMINI_TIMEOUT');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
