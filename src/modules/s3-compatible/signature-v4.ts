import { createHash, createHmac } from 'node:crypto';

import {
  S3_COMPATIBLE_MAX_PRESIGN_SECONDS,
  type S3CompatibleClientConfig,
  type S3CompatibleHttpMethod,
  type S3CompatibleQueryEntry,
} from './contracts.js';

const SIGNING_ALGORITHM = 'AWS4-HMAC-SHA256';
const SIGNING_SERVICE = 's3';
const SIGNING_TERMINATOR = 'aws4_request';
const EMPTY_PAYLOAD_HASH = createHash('sha256').update('').digest('hex');
const REGION_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/u;
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/u;
const MAX_QUERY_ENTRIES = 16;
const MAX_QUERY_NAME_LENGTH = 128;
const MAX_QUERY_VALUE_LENGTH = 4096;

export type S3PresignedRequestInput = {
  config: S3CompatibleClientConfig;
  method: S3CompatibleHttpMethod;
  objectKey: string;
  headers: Readonly<Record<string, string>>;
  expiresAt: Date;
  now: Date;
};

export type S3PresignedRequest = {
  url: string;
  headers: Readonly<Record<string, string>>;
  expiresAt: Date;
};

export type S3AuthorizedRequestInput = {
  config: S3CompatibleClientConfig;
  method: S3CompatibleHttpMethod;
  objectKey?: string;
  query?: ReadonlyArray<S3CompatibleQueryEntry>;
  headers?: Readonly<Record<string, string>>;
  payloadHash?: string;
  now: Date;
};

export type S3AuthorizedRequest = {
  url: string;
  headers: Readonly<Record<string, string>>;
};

type CanonicalHeaders = {
  canonical: string;
  signedNames: string;
  normalized: Record<string, string>;
};

const hashHex = (value: string | Buffer): string =>
  createHash('sha256').update(value).digest('hex');

const hmac = (key: string | Buffer, value: string): Buffer =>
  createHmac('sha256', key).update(value).digest();

const compareCodeUnits = (left: string, right: string): number => {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};

const encodeByte = (value: number): string =>
  `%${value.toString(16).toUpperCase().padStart(2, '0')}`;

export const encodeAwsUri = (value: string, preserveSlash = false): string => {
  let encoded = '';
  for (const byte of Buffer.from(value, 'utf8')) {
    const unreserved =
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      (byte >= 0x30 && byte <= 0x39) ||
      byte === 0x2d ||
      byte === 0x2e ||
      byte === 0x5f ||
      byte === 0x7e;
    if (unreserved || (preserveSlash && byte === 0x2f)) {
      encoded += String.fromCharCode(byte);
    } else {
      encoded += encodeByte(byte);
    }
  }
  return encoded;
};

const normalizeHeaderValue = (value: string): string =>
  value.trim().replace(/[\t ]+/gu, ' ');

const canonicalizeHeaders = (
  host: string,
  headers: Readonly<Record<string, string>>,
): CanonicalHeaders => {
  const normalized: Record<string, string> = { host };
  for (const [name, value] of Object.entries(headers)) {
    const normalizedName = name.trim().toLowerCase();
    if (!normalizedName || normalizedName === 'authorization') {
      throw new Error('S3-compatible signed header name is invalid');
    }
    normalized[normalizedName] = normalizeHeaderValue(value);
  }
  normalized.host = host;
  const names = Object.keys(normalized).sort(compareCodeUnits);
  return {
    canonical: `${names.map((name) => `${name}:${normalized[name]}`).join('\n')}\n`,
    signedNames: names.join(';'),
    normalized,
  };
};

const validateQueryEntries = (
  entries: ReadonlyArray<S3CompatibleQueryEntry>,
): void => {
  if (entries.length > MAX_QUERY_ENTRIES) {
    throw new Error('S3-compatible query has too many entries');
  }
  for (const [name, value] of entries) {
    if (
      !name ||
      name.length > MAX_QUERY_NAME_LENGTH ||
      value.length > MAX_QUERY_VALUE_LENGTH ||
      /[\r\n]/u.test(name) ||
      /[\r\n]/u.test(value)
    ) {
      throw new Error('S3-compatible query entry is invalid');
    }
  }
};

const canonicalizeQuery = (
  entries: ReadonlyArray<S3CompatibleQueryEntry>,
): string => {
  validateQueryEntries(entries);
  return entries
    .map(([name, value]) => [encodeAwsUri(name), encodeAwsUri(value)] as const)
    .sort(([leftName, leftValue], [rightName, rightValue]) => {
      const nameOrder = compareCodeUnits(leftName, rightName);
      return nameOrder === 0
        ? compareCodeUnits(leftValue, rightValue)
        : nameOrder;
    })
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
};

const formatAmzDate = (value: Date): string => {
  if (Number.isNaN(value.getTime())) {
    throw new Error('S3-compatible signing date is invalid');
  }
  return value.toISOString().replace(/[:-]|\.\d{3}/gu, '');
};

const dateStamp = (amzDate: string): string => amzDate.slice(0, 8);

const signingScope = (date: string, region: string): string =>
  `${date}/${region}/${SIGNING_SERVICE}/${SIGNING_TERMINATOR}`;

const signingKey = (
  secretAccessKey: string,
  date: string,
  region: string,
): Buffer =>
  hmac(
    hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), SIGNING_SERVICE),
    SIGNING_TERMINATOR,
  );

const createSignature = (input: {
  secretAccessKey: string;
  date: string;
  region: string;
  stringToSign: string;
}): string =>
  createHmac(
    'sha256',
    signingKey(input.secretAccessKey, input.date, input.region),
  )
    .update(input.stringToSign)
    .digest('hex');

const validateObjectKey = (objectKey: string): void => {
  if (
    !objectKey ||
    objectKey.startsWith('/') ||
    objectKey.endsWith('/') ||
    objectKey.includes('\\') ||
    objectKey.includes('//') ||
    objectKey.split('/').includes('..') ||
    objectKey.length > 1024
  ) {
    throw new Error('S3-compatible object key is invalid');
  }
};

export const validateS3CompatibleClientConfig = (
  config: S3CompatibleClientConfig,
): URL => {
  const endpoint = new URL(config.endpointUrl);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.pathname !== '' && endpoint.pathname !== '/')
  ) {
    throw new Error('S3-compatible endpoint URL is invalid');
  }
  if (
    config.bucket.length < 3 ||
    config.bucket.length > 63 ||
    !BUCKET_PATTERN.test(config.bucket) ||
    config.bucket.includes('..') ||
    config.bucket.endsWith('--x-s3')
  ) {
    throw new Error('S3-compatible bucket is invalid');
  }
  if (!REGION_PATTERN.test(config.region)) {
    throw new Error('S3-compatible region is invalid');
  }
  if (
    !config.credentials.accessKeyId.trim() ||
    !config.credentials.secretAccessKey.trim()
  ) {
    throw new Error('S3-compatible credentials are incomplete');
  }
  if (
    !Number.isInteger(config.timeoutMs) ||
    config.timeoutMs < 100 ||
    config.timeoutMs > 60_000
  ) {
    throw new Error('S3-compatible timeout is invalid');
  }
  return endpoint;
};

const buildRequestTarget = (
  config: S3CompatibleClientConfig,
  objectKey?: string,
): { canonicalUri: string; host: string; url: string } => {
  const endpoint = validateS3CompatibleClientConfig(config);
  const bucketPath = `/${encodeAwsUri(config.bucket)}`;
  if (objectKey === undefined) {
    return {
      canonicalUri: bucketPath,
      host: endpoint.host,
      url: `${endpoint.origin}${bucketPath}`,
    };
  }
  validateObjectKey(objectKey);
  const canonicalUri = `${bucketPath}/${encodeAwsUri(objectKey, true)}`;
  return {
    canonicalUri,
    host: endpoint.host,
    url: `${endpoint.origin}${canonicalUri}`,
  };
};

const buildStringToSign = (input: {
  amzDate: string;
  scope: string;
  canonicalRequest: string;
}): string =>
  [
    SIGNING_ALGORITHM,
    input.amzDate,
    input.scope,
    hashHex(input.canonicalRequest),
  ].join('\n');

export const createS3PresignedRequest = (
  input: S3PresignedRequestInput,
): S3PresignedRequest => {
  const target = buildRequestTarget(input.config, input.objectKey);
  const expiresSeconds = Math.floor(
    (input.expiresAt.getTime() - input.now.getTime()) / 1000,
  );
  if (
    !Number.isInteger(expiresSeconds) ||
    expiresSeconds < 1 ||
    expiresSeconds > S3_COMPATIBLE_MAX_PRESIGN_SECONDS
  ) {
    throw new Error('S3-compatible presigned expiry is invalid');
  }
  const amzDate = formatAmzDate(input.now);
  const date = dateStamp(amzDate);
  const scope = signingScope(date, input.config.region);
  const canonicalHeaders = canonicalizeHeaders(target.host, input.headers);
  const queryEntries: S3CompatibleQueryEntry[] = [
    ['X-Amz-Algorithm', SIGNING_ALGORITHM],
    ['X-Amz-Credential', `${input.config.credentials.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', canonicalHeaders.signedNames],
  ];
  if (input.config.credentials.sessionToken) {
    queryEntries.push([
      'X-Amz-Security-Token',
      input.config.credentials.sessionToken,
    ]);
  }
  const canonicalQuery = canonicalizeQuery(queryEntries);
  const canonicalRequest = [
    input.method,
    target.canonicalUri,
    canonicalQuery,
    canonicalHeaders.canonical,
    canonicalHeaders.signedNames,
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const signature = createSignature({
    secretAccessKey: input.config.credentials.secretAccessKey,
    date,
    region: input.config.region,
    stringToSign: buildStringToSign({
      amzDate,
      scope,
      canonicalRequest,
    }),
  });
  return {
    url: `${target.url}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    headers: { ...input.headers },
    expiresAt: new Date(input.now.getTime() + expiresSeconds * 1000),
  };
};

export const createS3AuthorizedRequest = (
  input: S3AuthorizedRequestInput,
): S3AuthorizedRequest => {
  const target = buildRequestTarget(input.config, input.objectKey);
  const amzDate = formatAmzDate(input.now);
  const date = dateStamp(amzDate);
  const scope = signingScope(date, input.config.region);
  const payloadHash = input.payloadHash ?? EMPTY_PAYLOAD_HASH;
  const headers: Record<string, string> = {
    ...(input.headers ?? {}),
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (input.config.credentials.sessionToken) {
    headers['x-amz-security-token'] = input.config.credentials.sessionToken;
  }
  const canonicalHeaders = canonicalizeHeaders(target.host, headers);
  const canonicalQuery = canonicalizeQuery(input.query ?? []);
  const canonicalRequest = [
    input.method,
    target.canonicalUri,
    canonicalQuery,
    canonicalHeaders.canonical,
    canonicalHeaders.signedNames,
    payloadHash,
  ].join('\n');
  const signature = createSignature({
    secretAccessKey: input.config.credentials.secretAccessKey,
    date,
    region: input.config.region,
    stringToSign: buildStringToSign({
      amzDate,
      scope,
      canonicalRequest,
    }),
  });
  return {
    url: canonicalQuery ? `${target.url}?${canonicalQuery}` : target.url,
    headers: {
      ...canonicalHeaders.normalized,
      authorization: `${SIGNING_ALGORITHM} Credential=${input.config.credentials.accessKeyId}/${scope},SignedHeaders=${canonicalHeaders.signedNames},Signature=${signature}`,
    },
  };
};
