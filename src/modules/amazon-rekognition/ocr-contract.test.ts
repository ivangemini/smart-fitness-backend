import { describe, expect, it } from 'vitest';

import {
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaOcrInput,
} from '../media-moderation/contracts.js';
import {
  AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES,
  AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES,
  AMAZON_REKOGNITION_OCR_MIN_CONFIDENCE,
  AmazonRekognitionOcrContractError,
  buildAmazonRekognitionOcrRequest,
  parseAmazonRekognitionOcrResponse,
} from './ocr-contract.js';

const input = (overrides: Partial<MediaOcrInput> = {}): MediaOcrInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_OCR_PARSER_VERSION,
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
  attempt: 1,
  ...overrides,
});

const geometry = {
  BoundingBox: { Height: 0.1, Left: 0.2, Top: 0.3, Width: 0.4 },
  Polygon: [
    { X: 0.2, Y: 0.3 },
    { X: 0.6, Y: 0.3 },
    { X: 0.6, Y: 0.4 },
    { X: 0.2, Y: 0.4 },
  ],
};

const line = (id: number, text: string) => ({
  Confidence: 99,
  DetectedText: text,
  Geometry: geometry,
  Id: id,
  Type: 'LINE',
});

const word = (id: number, parentId: number, text: string) => ({
  Confidence: 98,
  DetectedText: text,
  Geometry: geometry,
  Id: id,
  ParentId: parentId,
  Type: 'WORD',
});

const response = (overrides: Record<string, unknown> = {}): Buffer =>
  Buffer.from(
    JSON.stringify({
      TextDetections: [
        line(3, ' second   line '),
        word(5, 3, 'second'),
        line(1, ' first line '),
        word(4, 1, 'first'),
        word(6, 3, 'line'),
      ],
      TextModelVersion: '3.0',
      ...overrides,
    }),
    'utf8',
  );

describe('Amazon Rekognition OCR contract', () => {
  it('builds a fixed DetectText request from bounded JPEG bytes', () => {
    const request = buildAmazonRekognitionOcrRequest(input());

    expect(request).toMatchObject({
      operation: 'DetectText',
      service: 'rekognition',
      method: 'POST',
      path: '/',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': 'RekognitionService.DetectText',
      },
      maxResponseBytes: AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES,
    });
    expect(JSON.parse(request.body.toString('utf8'))).toEqual({
      Filters: {
        WordFilter: { MinConfidence: AMAZON_REKOGNITION_OCR_MIN_CONFIDENCE },
      },
      Image: { Bytes: input().image.toString('base64') },
    });
  });

  it('rejects invalid input without reflecting image bytes', () => {
    const invalidInputs = [
      input({ schemaVersion: 2 as 1 }),
      input({ parserVersion: 2 as 1 }),
      input({ mimeType: 'image/png' as 'image/jpeg' }),
      input({ image: Buffer.alloc(0) }),
      input({ image: Buffer.alloc(AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES + 1) }),
      input({ width: 0 }),
      input({ height: Number.NaN }),
      input({ attempt: 0 }),
    ];

    for (const candidate of invalidInputs) {
      expect(() => buildAmazonRekognitionOcrRequest(candidate)).toThrowError(
        new AmazonRekognitionOcrContractError('invalid_request'),
      );
    }
  });

  it('orders validated lines and omits duplicate word projections', () => {
    expect(parseAmazonRekognitionOcrResponse(response())).toEqual({
      model: '3.0',
      output: {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_OCR_PARSER_VERSION,
        text: 'first line\nsecond line',
      },
    });
  });

  it('accepts an empty result as empty OCR text', () => {
    expect(
      parseAmazonRekognitionOcrResponse(
        response({ TextDetections: [], TextModelVersion: '3.2.1' }),
      ),
    ).toEqual({
      model: '3.2.1',
      output: {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_OCR_PARSER_VERSION,
        text: '',
      },
    });
  });

  it('rejects duplicate identifiers and invalid parent relationships', () => {
    const invalidDetections = [
      [line(1, 'one'), line(1, 'two')],
      [line(1, 'one'), { ...word(2, 9, 'orphan') }],
      [{ ...line(1, 'one'), ParentId: 2 }],
      [word(1, 0, 'orphan')],
    ];

    for (const TextDetections of invalidDetections) {
      expect(() =>
        parseAmazonRekognitionOcrResponse(response({ TextDetections })),
      ).toThrowError(
        new AmazonRekognitionOcrContractError('invalid_response'),
      );
    }
  });

  it('rejects more than 100 words', () => {
    const TextDetections = [
      line(0, 'line'),
      ...Array.from({ length: 101 }, (_, index) =>
        word(index + 1, 0, `word${index}`),
      ),
    ];
    expect(() =>
      parseAmazonRekognitionOcrResponse(response({ TextDetections })),
    ).toThrowError(new AmazonRekognitionOcrContractError('invalid_response'));
  });

  it('rejects model-major drift and malformed provider payloads', () => {
    const invalidBodies = [
      response({ TextModelVersion: '4.0' }),
      response({ TextModelVersion: 'current' }),
      Buffer.from('{not-json'),
      Buffer.alloc(AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES + 1),
      Buffer.from(JSON.stringify({ TextDetections: [] })),
      Buffer.from(
        JSON.stringify({
          TextDetections: [],
          TextModelVersion: '3.0',
          Unknown: true,
        }),
      ),
    ];

    for (const body of invalidBodies) {
      expect(() => parseAmazonRekognitionOcrResponse(body)).toThrow(
        AmazonRekognitionOcrContractError,
      );
    }
  });

  it('rejects invalid geometry, control text, and aggregate overflow', () => {
    const invalidDetections = [
      [{ ...line(1, 'line'), Geometry: { ...geometry, Polygon: [] } }],
      [line(1, 'unsafe\u0000text')],
      Array.from({ length: 6 }, (_, index) =>
        line(index, 'x'.repeat(1_000)),
      ),
    ];

    for (const TextDetections of invalidDetections) {
      expect(() =>
        parseAmazonRekognitionOcrResponse(response({ TextDetections })),
      ).toThrowError(
        new AmazonRekognitionOcrContractError('invalid_response'),
      );
    }
  });

  it('uses constant non-reflective contract errors', () => {
    const sensitive = 'raw-ocr-sensitive-value';
    try {
      parseAmazonRekognitionOcrResponse(
        response({ TextDetections: [line(1, `${sensitive}\u0000`)] }),
      );
      throw new Error('Expected parser failure');
    } catch (error) {
      expect(error).toBeInstanceOf(AmazonRekognitionOcrContractError);
      expect(String(error)).not.toContain(sensitive);
    }
  });
});
