import { z } from 'zod';

import {
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  mediaOcrOutputSchema,
  type MediaOcrInput,
  type MediaOcrOutput,
} from '../media-moderation/contracts.js';
import type { AmazonRekognitionJsonRequest } from './signature-v4.js';

export const AMAZON_REKOGNITION_OCR_PROVIDER = 'amazon_rekognition' as const;
export const AMAZON_REKOGNITION_OCR_OPERATION = 'DetectText' as const;
export const AMAZON_REKOGNITION_OCR_TARGET =
  'RekognitionService.DetectText' as const;
export const AMAZON_REKOGNITION_OCR_MIN_CONFIDENCE = 80 as const;
export const AMAZON_REKOGNITION_OCR_MODEL_MAJOR = 3 as const;
export const AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES = 256 * 1024;
export const AMAZON_REKOGNITION_OCR_MAX_DETECTIONS = 256;
export const AMAZON_REKOGNITION_OCR_MAX_WORDS = 100;
export const AMAZON_REKOGNITION_OCR_MAX_TEXT_LENGTH = 5_000;

export const AMAZON_REKOGNITION_OCR_ERROR_CODES = [
  'invalid_request',
  'invalid_response',
  'unsupported_model',
] as const;
export type AmazonRekognitionOcrErrorCode =
  (typeof AMAZON_REKOGNITION_OCR_ERROR_CODES)[number];

export class AmazonRekognitionOcrContractError extends Error {
  constructor(readonly code: AmazonRekognitionOcrErrorCode) {
    super('Amazon Rekognition OCR contract failed');
    this.name = 'AmazonRekognitionOcrContractError';
  }
}

export type AmazonRekognitionOcrRequest = AmazonRekognitionJsonRequest & {
  operation: typeof AMAZON_REKOGNITION_OCR_OPERATION;
  headers: Readonly<{
    'content-type': 'application/x-amz-json-1.1';
    'x-amz-target': typeof AMAZON_REKOGNITION_OCR_TARGET;
  }>;
  maxResponseBytes: typeof AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES;
};

export type ParsedAmazonRekognitionOcrResponse = {
  model: string;
  output: MediaOcrOutput;
};

const boundedRatio = z.number().min(0).max(1);
const pointSchema = z
  .object({
    X: boundedRatio,
    Y: boundedRatio,
  })
  .strict();
const boundingBoxSchema = z
  .object({
    Height: boundedRatio,
    Left: boundedRatio,
    Top: boundedRatio,
    Width: boundedRatio,
  })
  .strict();
const geometrySchema = z
  .object({
    BoundingBox: boundingBoxSchema,
    Polygon: z.array(pointSchema).min(3).max(10),
  })
  .strict();
const textDetectionSchema = z
  .object({
    Confidence: z.number().min(0).max(100),
    DetectedText: z.string().min(1).max(1_000),
    Geometry: geometrySchema.optional(),
    Id: z.number().int().min(0).max(10_000),
    ParentId: z.number().int().min(0).max(10_000).nullable().optional(),
    Type: z.enum(['LINE', 'WORD']),
  })
  .strict();
const responseSchema = z
  .object({
    TextDetections: z
      .array(textDetectionSchema)
      .max(AMAZON_REKOGNITION_OCR_MAX_DETECTIONS),
    TextModelVersion: z.string().min(1).max(32),
  })
  .strict();

const assertOcrInput = (input: MediaOcrInput): void => {
  if (
    input.schemaVersion !== MEDIA_MODERATION_SCHEMA_VERSION ||
    input.parserVersion !== MEDIA_OCR_PARSER_VERSION ||
    input.mimeType !== 'image/jpeg' ||
    !Buffer.isBuffer(input.image) ||
    input.image.length === 0 ||
    input.image.length > AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES ||
    !Number.isSafeInteger(input.width) ||
    input.width < 1 ||
    !Number.isSafeInteger(input.height) ||
    input.height < 1 ||
    !Number.isSafeInteger(input.attempt) ||
    input.attempt < 1
  ) {
    throw new AmazonRekognitionOcrContractError('invalid_request');
  }
};

export const buildAmazonRekognitionOcrRequest = (
  input: MediaOcrInput,
): AmazonRekognitionOcrRequest => {
  assertOcrInput(input);
  const body = Buffer.from(
    JSON.stringify({
      Filters: {
        WordFilter: {
          MinConfidence: AMAZON_REKOGNITION_OCR_MIN_CONFIDENCE,
        },
      },
      Image: { Bytes: input.image.toString('base64') },
    }),
    'utf8',
  );
  return {
    operation: AMAZON_REKOGNITION_OCR_OPERATION,
    service: 'rekognition',
    method: 'POST',
    path: '/',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': AMAZON_REKOGNITION_OCR_TARGET,
    },
    body,
    maxResponseBytes: AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES,
  };
};

const parseResponseJson = (body: Buffer): unknown => {
  if (
    !Buffer.isBuffer(body) ||
    body.length === 0 ||
    body.length > AMAZON_REKOGNITION_OCR_MAX_RESPONSE_BYTES
  ) {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
};

const validateModel = (model: string): void => {
  const match = /^(\d+)(?:\.\d+){0,2}$/u.exec(model);
  if (!match) {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
  if (Number(match[1]) !== AMAZON_REKOGNITION_OCR_MODEL_MAJOR) {
    throw new AmazonRekognitionOcrContractError('unsupported_model');
  }
};

const normalizeDetectedLine = (value: string): string => {
  const normalized = value.trim().replace(/\s+/gu, ' ');
  const hasControlCharacter = Array.from(normalized).some((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint !== undefined && (codePoint < 32 || codePoint === 127);
  });
  if (!normalized || hasControlCharacter) {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
  return normalized;
};

const buildValidatedText = (
  detections: z.infer<typeof textDetectionSchema>[],
): string => {
  const ids = new Set<number>();
  const lineIds = new Set<number>();
  let wordCount = 0;

  for (const detection of detections) {
    if (ids.has(detection.Id)) {
      throw new AmazonRekognitionOcrContractError('invalid_response');
    }
    ids.add(detection.Id);
    if (detection.Type === 'LINE') {
      if (detection.ParentId !== undefined && detection.ParentId !== null) {
        throw new AmazonRekognitionOcrContractError('invalid_response');
      }
      lineIds.add(detection.Id);
    } else {
      wordCount += 1;
      if (wordCount > AMAZON_REKOGNITION_OCR_MAX_WORDS) {
        throw new AmazonRekognitionOcrContractError('invalid_response');
      }
    }
  }

  for (const detection of detections) {
    if (
      detection.Type === 'WORD' &&
      (detection.ParentId === undefined ||
        detection.ParentId === null ||
        !lineIds.has(detection.ParentId))
    ) {
      throw new AmazonRekognitionOcrContractError('invalid_response');
    }
  }

  const text = detections
    .filter((detection) => detection.Type === 'LINE')
    .sort((left, right) => left.Id - right.Id)
    .map((detection) => normalizeDetectedLine(detection.DetectedText))
    .join('\n');
  if (text.length > AMAZON_REKOGNITION_OCR_MAX_TEXT_LENGTH) {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
  return text;
};

export const parseAmazonRekognitionOcrResponse = (
  body: Buffer,
): ParsedAmazonRekognitionOcrResponse => {
  const parsed = responseSchema.safeParse(parseResponseJson(body));
  if (!parsed.success) {
    throw new AmazonRekognitionOcrContractError('invalid_response');
  }
  validateModel(parsed.data.TextModelVersion);
  const output = mediaOcrOutputSchema.parse({
    schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
    parserVersion: MEDIA_OCR_PARSER_VERSION,
    text: buildValidatedText(parsed.data.TextDetections),
  });
  return {
    model: parsed.data.TextModelVersion,
    output,
  };
};
