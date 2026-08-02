import {
  S3_COMPATIBLE_MAX_LIST_BODY_BYTES,
  type S3CompatibleQueryEntry,
} from './contracts.js';

export const S3_LIST_OBJECTS_MAX_KEYS = 64 as const;
const MAX_CONTINUATION_TOKEN_LENGTH = 4096;
const MAX_XML_TEXT_LENGTH = 8192;
const XML_ENTITY_PATTERN = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/gu;

export type S3ListObjectsV2Page = {
  keys: string[];
  nextContinuationToken: string | null;
};

export type ParseS3ListObjectsV2Input = {
  body: Buffer;
  bucket: string;
  prefix: string;
  maxKeys?: number;
};

const fail = (): never => {
  throw new Error('S3-compatible list response is invalid');
};

const decodeUtf8 = (body: Buffer): string => {
  if (body.length < 1 || body.length > S3_COMPATIBLE_MAX_LIST_BODY_BYTES) {
    return fail();
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return fail();
  }
};

const decodeXmlText = (value: string): string => {
  if (value.length > MAX_XML_TEXT_LENGTH) return fail();
  if (value.replace(XML_ENTITY_PATTERN, '').includes('&')) return fail();
  return value.replace(XML_ENTITY_PATTERN, (_match, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const radix = entity.startsWith('#x') ? 16 : 10;
        const source = entity.slice(radix === 16 ? 2 : 1);
        const codePoint = Number.parseInt(source, radix);
        if (
          !Number.isSafeInteger(codePoint) ||
          codePoint < 0 ||
          codePoint > 0x10ffff ||
          (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ) {
          return fail();
        }
        return String.fromCodePoint(codePoint);
      }
    }
  });
};

const tagValues = (xml: string, tag: string): string[] => {
  const pattern = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'gu');
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? '');
};

const readSingleTag = (
  xml: string,
  tag: string,
  required = true,
): string | null => {
  const values = tagValues(xml, tag);
  if (values.length === 0 && !required) return null;
  if (values.length !== 1) return fail();
  return decodeXmlText(values[0] ?? '');
};

const readInteger = (xml: string, tag: string): number => {
  const value = readSingleTag(xml, tag);
  if (value === null || !/^\d+$/u.test(value)) return fail();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return fail();
  return parsed;
};

const decodeUrlValue = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return fail();
  }
};

const readRoot = (body: Buffer): string => {
  const xml = decodeUtf8(body).trim();
  if (
    !xml ||
    xml.includes('<!DOCTYPE') ||
    xml.includes('<!ENTITY') ||
    xml.includes('<Error>')
  ) {
    return fail();
  }
  const match = /^(?:<\?xml[^?]*\?>\s*)?<ListBucketResult(?:\s[^>]*)?>([\s\S]*)<\/ListBucketResult>$/u.exec(
    xml,
  );
  return match?.[1] ?? fail();
};

const readContents = (root: string): string[] => {
  const blocks = [
    ...root.matchAll(/<Contents>([\s\S]*?)<\/Contents>/gu),
  ];
  if (blocks.length > S3_LIST_OBJECTS_MAX_KEYS) return fail();
  return blocks.map((block) => {
    const key = readSingleTag(block[1] ?? '', 'Key');
    if (key === null) return fail();
    return decodeUrlValue(key);
  });
};

export const buildS3ListObjectsV2Query = (
  prefix: string,
  continuationToken?: string,
): S3CompatibleQueryEntry[] => {
  if (!prefix || prefix.length > 1024 || /[\r\n]/u.test(prefix)) {
    throw new Error('S3-compatible list prefix is invalid');
  }
  if (
    continuationToken !== undefined &&
    (!continuationToken ||
      continuationToken.length > MAX_CONTINUATION_TOKEN_LENGTH ||
      /[\r\n]/u.test(continuationToken))
  ) {
    throw new Error('S3-compatible continuation token is invalid');
  }
  return [
    ['encoding-type', 'url'],
    ['list-type', '2'],
    ['max-keys', String(S3_LIST_OBJECTS_MAX_KEYS)],
    ['prefix', prefix],
    ...(continuationToken
      ? ([['continuation-token', continuationToken]] as const)
      : []),
  ];
};

export const parseS3ListObjectsV2Response = (
  input: ParseS3ListObjectsV2Input,
): S3ListObjectsV2Page => {
  const root = readRoot(input.body);
  const expectedMaxKeys = input.maxKeys ?? S3_LIST_OBJECTS_MAX_KEYS;
  const name = readSingleTag(root, 'Name');
  const encodingType = readSingleTag(root, 'EncodingType');
  const encodedPrefix = readSingleTag(root, 'Prefix');
  const isTruncated = readSingleTag(root, 'IsTruncated');
  const maxKeys = readInteger(root, 'MaxKeys');
  const keyCount = readInteger(root, 'KeyCount');

  if (
    name !== input.bucket ||
    encodingType !== 'url' ||
    encodedPrefix === null ||
    decodeUrlValue(encodedPrefix) !== input.prefix ||
    (isTruncated !== 'true' && isTruncated !== 'false') ||
    maxKeys < 1 ||
    maxKeys > expectedMaxKeys ||
    keyCount > maxKeys ||
    root.includes('<CommonPrefixes>') ||
    root.includes('<Delimiter>')
  ) {
    return fail();
  }

  const keys = readContents(root);
  if (keys.length !== keyCount || new Set(keys).size !== keys.length) {
    return fail();
  }
  if (keys.some((key) => !key.startsWith(input.prefix))) return fail();

  const nextToken = readSingleTag(root, 'NextContinuationToken', false);
  if (
    (isTruncated === 'true' &&
      (!nextToken || nextToken.length > MAX_CONTINUATION_TOKEN_LENGTH)) ||
    (isTruncated === 'false' && nextToken !== null)
  ) {
    return fail();
  }

  return {
    keys,
    nextContinuationToken: nextToken,
  };
};
