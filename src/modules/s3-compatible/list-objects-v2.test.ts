import { describe, expect, it } from 'vitest';

import {
  S3_LIST_OBJECTS_MAX_KEYS,
  buildS3ListObjectsV2Query,
  parseS3ListObjectsV2Response,
} from './list-objects-v2.js';

const bucket = 'public-media-test';
const prefix =
  'public/social-media/v1/11111111-1111-4111-8111-111111111111/';
const firstKey = `${prefix}avatar_64/${'a'.repeat(64)}.jpg`;
const secondKey = `${prefix}avatar_128/${'b'.repeat(64)}.jpg`;

const listBody = (input: {
  keys: string[];
  truncated?: boolean;
  nextToken?: string;
  responsePrefix?: string;
  keyCount?: number;
}): Buffer => {
  const contents = input.keys
    .map(
      (key) =>
        `<Contents><Key>${encodeURIComponent(key)}</Key><Size>4</Size></Contents>`,
    )
    .join('');
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?>` +
      `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
      `<Name>${bucket}</Name>` +
      `<Prefix>${encodeURIComponent(input.responsePrefix ?? prefix)}</Prefix>` +
      `<EncodingType>url</EncodingType>` +
      `<KeyCount>${input.keyCount ?? input.keys.length}</KeyCount>` +
      `<MaxKeys>${S3_LIST_OBJECTS_MAX_KEYS}</MaxKeys>` +
      `<IsTruncated>${input.truncated === true}</IsTruncated>` +
      contents +
      (input.nextToken
        ? `<NextContinuationToken>${input.nextToken.replace('&', '&amp;')}</NextContinuationToken>`
        : '') +
      `</ListBucketResult>`,
  );
};

describe('S3 ListObjectsV2 boundary', () => {
  it('builds bounded URL-encoded listing queries', () => {
    expect(buildS3ListObjectsV2Query(prefix, 'opaque/token==')).toEqual([
      ['encoding-type', 'url'],
      ['list-type', '2'],
      ['max-keys', String(S3_LIST_OBJECTS_MAX_KEYS)],
      ['prefix', prefix],
      ['continuation-token', 'opaque/token=='],
    ]);
  });

  it('parses a strict paginated URL-encoded response', () => {
    expect(
      parseS3ListObjectsV2Response({
        body: listBody({
          keys: [firstKey, secondKey],
          truncated: true,
          nextToken: 'opaque&amp;token',
        }),
        bucket,
        prefix,
      }),
    ).toEqual({
      keys: [firstKey, secondKey],
      nextContinuationToken: 'opaque&amp;token',
    });
  });

  it('rejects inconsistent counts, prefixes, duplicates, and entities', () => {
    expect(() =>
      parseS3ListObjectsV2Response({
        body: listBody({ keys: [firstKey], keyCount: 2 }),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
    expect(() =>
      parseS3ListObjectsV2Response({
        body: listBody({ keys: [firstKey], responsePrefix: 'public/foreign/' }),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
    expect(() =>
      parseS3ListObjectsV2Response({
        body: listBody({ keys: [firstKey, firstKey] }),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
    expect(() =>
      parseS3ListObjectsV2Response({
        body: Buffer.from(
          '<!DOCTYPE x [<!ENTITY leak "secret">]><ListBucketResult></ListBucketResult>',
        ),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
  });

  it('rejects missing or unexpected continuation tokens', () => {
    expect(() =>
      parseS3ListObjectsV2Response({
        body: listBody({ keys: [firstKey], truncated: true }),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
    expect(() =>
      parseS3ListObjectsV2Response({
        body: listBody({
          keys: [firstKey],
          truncated: false,
          nextToken: 'unexpected',
        }),
        bucket,
        prefix,
      }),
    ).toThrow('list response');
  });
});
