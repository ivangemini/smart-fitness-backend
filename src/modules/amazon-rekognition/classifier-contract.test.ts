import { describe, expect, it } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  type MediaClassifierInput,
} from '../media-moderation/contracts.js';
import {
  AMAZON_REKOGNITION_CLASSIFIER_MAX_IMAGE_BYTES,
  AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES,
  AMAZON_REKOGNITION_CLASSIFIER_MIN_CONFIDENCE,
  AMAZON_REKOGNITION_CLASSIFIER_TARGET,
  AmazonRekognitionClassifierContractError,
  buildAmazonRekognitionClassifierRequest,
  parseAmazonRekognitionClassifierResponse,
} from './classifier-contract.js';

const input = (
  overrides: Partial<MediaClassifierInput> = {},
): MediaClassifierInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  assetType: 'avatar',
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
  attempt: 1,
  ...overrides,
});

const response = (value: unknown): Buffer =>
  Buffer.from(JSON.stringify(value), 'utf8');

const label = (
  Name: string,
  ParentName: string,
  TaxonomyLevel: number,
  Confidence = 95,
) => ({ Confidence, Name, ParentName, TaxonomyLevel });

const expectContractError = (
  operation: () => unknown,
  code:
    | 'invalid_request'
    | 'invalid_response'
    | 'unsupported_model'
    | 'unsupported_label',
): void => {
  try {
    operation();
    throw new Error('Expected classifier contract error');
  } catch (error) {
    expect(error).toBeInstanceOf(AmazonRekognitionClassifierContractError);
    expect(error).toMatchObject({ code });
  }
};

describe('Amazon Rekognition classifier request contract', () => {
  it('builds the exact endpoint-relative DetectModerationLabels request', () => {
    const source = input();
    const built = buildAmazonRekognitionClassifierRequest(source);

    expect(built).toMatchObject({
      operation: 'DetectModerationLabels',
      service: 'rekognition',
      method: 'POST',
      path: '/',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': AMAZON_REKOGNITION_CLASSIFIER_TARGET,
      },
      maxResponseBytes: AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES,
    });
    expect(JSON.parse(built.body.toString('utf8'))).toEqual({
      Image: { Bytes: source.image.toString('base64') },
      MinConfidence: AMAZON_REKOGNITION_CLASSIFIER_MIN_CONFIDENCE,
    });
  });

  it('rejects invalid versions, media, dimensions, attempts, and image bounds', () => {
    const invalidInputs: MediaClassifierInput[] = [
      input({ schemaVersion: 2 as never }),
      input({ parserVersion: 2 as never }),
      input({ policyVersion: 'other' as never }),
      input({ mimeType: 'image/png' as never }),
      input({ image: Buffer.alloc(0) }),
      input({
        image: Buffer.alloc(
          AMAZON_REKOGNITION_CLASSIFIER_MAX_IMAGE_BYTES + 1,
        ),
      }),
      input({ width: 0 }),
      input({ height: 0 }),
      input({ attempt: 0 }),
    ];

    for (const invalid of invalidInputs) {
      expectContractError(
        () => buildAmazonRekognitionClassifierRequest(invalid),
        'invalid_request',
      );
    }
  });
});

describe('Amazon Rekognition classifier response contract', () => {
  it('strictly maps supported version 7 taxonomy into internal signals', () => {
    const parsed = parseAmazonRekognitionClassifierResponse(
      response({
        ModerationLabels: [
          label('Explicit', '', 1, 96),
          label('Explicit Sexual Activity', 'Explicit', 2, 96),
          label('Swimwear or Underwear', '', 1, 88),
          label(
            'Female Swimwear or Underwear',
            'Swimwear or Underwear',
            2,
            88,
          ),
          label('Violence', '', 1, 95),
          label('Graphic Violence', 'Violence', 2, 95),
          label('Self-Harm', 'Graphic Violence', 3, 95),
          label('Hate Symbols', '', 1, 92),
          label('Nazi Party', 'Hate Symbols', 2, 92),
        ],
        ModerationModelVersion: '7.0',
        ContentTypes: [{ Confidence: 99.5, Name: 'Photographic' }],
      }),
    );

    expect(parsed.model).toBe('7.0');
    expect(parsed.output).toEqual({
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
      policyVersion: MEDIA_MODERATION_POLICY_VERSION,
      categories: [
        {
          category: 'sexual_explicit',
          confidence: 'high',
          severity: 'critical',
        },
        {
          category: 'sexualized_presentation',
          confidence: 'medium',
          severity: 'medium',
        },
        {
          category: 'graphic_violence',
          confidence: 'high',
          severity: 'high',
        },
        {
          category: 'hate_symbol',
          confidence: 'high',
          severity: 'high',
        },
        {
          category: 'self_harm',
          confidence: 'high',
          severity: 'critical',
        },
      ],
      fitnessContexts: [],
      riskContexts: ['erotic_context', 'sexual_activity'],
    });
  });

  it('accepts bounded current taxonomy labels that have no policy mapping', () => {
    const parsed = parseAmazonRekognitionClassifierResponse(
      response({
        ModerationLabels: [
          label('Alcohol', '', 1, 99),
          label('Alcohol Use', 'Alcohol', 2, 99),
          label('Drinking', 'Alcohol Use', 3, 99),
        ],
        ModerationModelVersion: '7.0',
      }),
    );

    expect(parsed.output.categories).toEqual([]);
    expect(parsed.output.fitnessContexts).toEqual([]);
    expect(parsed.output.riskContexts).toEqual([]);
  });

  it('rejects malformed JSON, unknown fields, custom adapters, and model drift', () => {
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          Buffer.from('{not-json', 'utf8'),
        ),
      'invalid_response',
    );
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          response({
            ModerationLabels: [],
            ModerationModelVersion: '7.0',
            Unknown: true,
          }),
        ),
      'invalid_response',
    );
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          response({
            ModerationLabels: [],
            ModerationModelVersion: '7.0',
            ProjectVersion:
              'arn:aws:rekognition:region:123456789012:project/p/version/v/1',
          }),
        ),
      'invalid_response',
    );
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          response({
            ModerationLabels: [],
            ModerationModelVersion: '8.0',
          }),
        ),
      'unsupported_model',
    );
  });

  it('rejects unknown, duplicate, and structurally inconsistent labels', () => {
    const cases: Array<{
      labels: unknown[];
      code: 'invalid_response' | 'unsupported_label';
    }> = [
      {
        labels: [label('Future Category', '', 1)],
        code: 'unsupported_label',
      },
      {
        labels: [label('Violence', '', 1), label('Violence', '', 1)],
        code: 'invalid_response',
      },
      {
        labels: [label('Self-Harm', 'Violence', 2)],
        code: 'invalid_response',
      },
    ];

    for (const current of cases) {
      expectContractError(
        () =>
          parseAmazonRekognitionClassifierResponse(
            response({
              ModerationLabels: current.labels,
              ModerationModelVersion: '7.0',
            }),
          ),
        current.code,
      );
    }
  });

  it('rejects duplicate content types and oversized responses', () => {
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          response({
            ModerationLabels: [],
            ModerationModelVersion: '7.0',
            ContentTypes: [
              { Confidence: 90, Name: 'Animated' },
              { Confidence: 80, Name: 'Animated' },
            ],
          }),
        ),
      'invalid_response',
    );
    expectContractError(
      () =>
        parseAmazonRekognitionClassifierResponse(
          Buffer.alloc(AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES + 1),
        ),
      'invalid_response',
    );
  });

  it('uses constant errors without reflecting provider payloads', () => {
    const secret = 'secret-provider-payload-value';
    try {
      parseAmazonRekognitionClassifierResponse(
        response({
          ModerationLabels: [],
          ModerationModelVersion: '7.0',
          [secret]: true,
        }),
      );
      throw new Error('Expected classifier contract error');
    } catch (error) {
      expect(error).toBeInstanceOf(AmazonRekognitionClassifierContractError);
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  });
});
