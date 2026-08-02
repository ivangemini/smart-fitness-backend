import { createHash, createHmac } from 'node:crypto';

import {
  buildAmazonRekognitionEndpoint,
  type AmazonRekognitionRegion,
} from './endpoint.js';

const SIGNING_ALGORITHM = 'AWS4-HMAC-SHA256';
const SIGNING_SERVICE = 'rekognition';
const SIGNING_TERMINATOR = 'aws4_request';
const MAX_ACCESS_KEY_ID_LENGTH = 256;
const MAX_SECRET_ACCESS_KEY_LENGTH = 256;
const MAX_SESSION_TOKEN_LENGTH = 8_000;
const ACCESS_KEY_ID_PATTERN = /^[A-Za-z0-9]+$/u;

export const AMAZON_REKOGNITION_APPROVED_TARGETS = [
  'RekognitionService.DetectModerationLabels',
  'RekognitionService.DetectText',
] as const;
export type AmazonRekognitionApprovedTarget =
  (typeof AMAZON_REKOGNITION_APPROVED_TARGETS)[number];

export type AmazonRekognitionJsonRequest = {
  service: 'rekognition';
  method: 'POST';
  path: '/';
  headers: Readonly<{
    'content-type': 'application/x-amz-json-1.1';
    'x-amz-target': AmazonRekognitionApprovedTarget;
  }>;
  body: Buffer;
};

export type AmazonRekognitionCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
};

export type AmazonRekognitionSignedRequest = {
  url: string;
  headers: Readonly<Record<string, string>>;
  body: Buffer;
};

export const AMAZON_REKOGNITION_SIGNING_ERROR_CODES = [
  'invalid_credentials',
  'invalid_date',
  'invalid_request',
] as const;
export type AmazonRekognitionSigningErrorCode =
  (typeof AMAZON_REKOGNITION_SIGNING_ERROR_CODES)[number];

export class AmazonRekognitionSigningError extends Error {
  constructor(readonly code: AmazonRekognitionSigningErrorCode) {
    super('Amazon Rekognition request signing failed');
    this.name = 'AmazonRekognitionSigningError';
  }
}

const approvedTargets = new Set<string>(AMAZON_REKOGNITION_APPROVED_TARGETS);

const hashHex = (value: string | Buffer): string =>
  createHash('sha256').update(value).digest('hex');

const hmac = (key: string | Buffer, value: string): Buffer =>
  createHmac('sha256', key).update(value).digest();

const formatAmzDate = (value: Date): string => {
  if (Number.isNaN(value.getTime())) {
    throw new AmazonRekognitionSigningError('invalid_date');
  }
  return value.toISOString().replace(/[:-]|\.\d{3}/gu, '');
};

const normalizeHeaderValue = (value: string): string =>
  value.trim().replace(/[\t ]+/gu, ' ');

const validateCredentials = (
  credentials: AmazonRekognitionCredentials,
): void => {
  if (
    !ACCESS_KEY_ID_PATTERN.test(credentials.accessKeyId) ||
    credentials.accessKeyId.length > MAX_ACCESS_KEY_ID_LENGTH ||
    !credentials.secretAccessKey ||
    credentials.secretAccessKey.length > MAX_SECRET_ACCESS_KEY_LENGTH ||
    /[\r\n]/u.test(credentials.secretAccessKey) ||
    (credentials.sessionToken !== undefined &&
      (!credentials.sessionToken ||
        credentials.sessionToken.length > MAX_SESSION_TOKEN_LENGTH ||
        /[\r\n]/u.test(credentials.sessionToken)))
  ) {
    throw new AmazonRekognitionSigningError('invalid_credentials');
  }
};

const validateRequest = (request: AmazonRekognitionJsonRequest): void => {
  if (
    request.method !== 'POST' ||
    request.path !== '/' ||
    request.service !== 'rekognition' ||
    request.headers['content-type'] !== 'application/x-amz-json-1.1' ||
    !approvedTargets.has(request.headers['x-amz-target']) ||
    !Buffer.isBuffer(request.body) ||
    request.body.length === 0
  ) {
    throw new AmazonRekognitionSigningError('invalid_request');
  }
};

const createSigningKey = (
  secretAccessKey: string,
  date: string,
  region: string,
): Buffer =>
  hmac(
    hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), SIGNING_SERVICE),
    SIGNING_TERMINATOR,
  );

export const createAmazonRekognitionSignedRequest = (input: {
  request: AmazonRekognitionJsonRequest;
  region: AmazonRekognitionRegion;
  credentials: AmazonRekognitionCredentials;
  now: Date;
}): AmazonRekognitionSignedRequest => {
  validateRequest(input.request);
  validateCredentials(input.credentials);

  const endpoint = buildAmazonRekognitionEndpoint(input.region);
  const amzDate = formatAmzDate(input.now);
  const date = amzDate.slice(0, 8);
  const payloadHash = hashHex(input.request.body);
  const signingHeaders: Record<string, string> = {
    'content-type': input.request.headers['content-type'],
    host: endpoint.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    'x-amz-target': input.request.headers['x-amz-target'],
  };
  if (input.credentials.sessionToken) {
    signingHeaders['x-amz-security-token'] = input.credentials.sessionToken;
  }

  const signedNames = Object.keys(signingHeaders).sort();
  const canonicalHeaders = `${signedNames
    .map(
      (name) => `${name}:${normalizeHeaderValue(signingHeaders[name] ?? '')}`,
    )
    .join('\n')}\n`;
  const signedHeaderNames = signedNames.join(';');
  const canonicalRequest = [
    input.request.method,
    input.request.path,
    '',
    canonicalHeaders,
    signedHeaderNames,
    payloadHash,
  ].join('\n');
  const scope = `${date}/${input.region}/${SIGNING_SERVICE}/${SIGNING_TERMINATOR}`;
  const stringToSign = [
    SIGNING_ALGORITHM,
    amzDate,
    scope,
    hashHex(canonicalRequest),
  ].join('\n');
  const signature = createHmac(
    'sha256',
    createSigningKey(input.credentials.secretAccessKey, date, input.region),
  )
    .update(stringToSign)
    .digest('hex');

  const transportHeaders = Object.fromEntries(
    Object.entries(signingHeaders).filter(([name]) => name !== 'host'),
  );
  return {
    url: endpoint.href,
    headers: {
      ...transportHeaders,
      authorization: `${SIGNING_ALGORITHM} Credential=${input.credentials.accessKeyId}/${scope},SignedHeaders=${signedHeaderNames},Signature=${signature}`,
    },
    body: Buffer.from(input.request.body),
  };
};
