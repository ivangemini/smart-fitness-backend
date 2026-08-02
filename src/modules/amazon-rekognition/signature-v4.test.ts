import { describe, expect, it } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  type MediaClassifierInput,
} from '../media-moderation/contracts.js';
import { buildAmazonRekognitionClassifierRequest } from './classifier-contract.js';
import {
  AmazonRekognitionEndpointError,
  buildAmazonRekognitionClassifierEndpoint,
  isAmazonRekognitionClassifierRegion,
} from './endpoint.js';
import {
  AmazonRekognitionSigningError,
  createAmazonRekognitionSignedRequest,
} from './signature-v4.js';

const classifierInput = (): MediaClassifierInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  assetType: 'avatar',
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
  attempt: 1,
});

const credentials = {
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
};

const expectConstantError = (
  operation: () => unknown,
  constructor:
    | typeof AmazonRekognitionEndpointError
    | typeof AmazonRekognitionSigningError,
  secret?: string,
): void => {
  try {
    operation();
    throw new Error('Expected bounded Rekognition error');
  } catch (error) {
    expect(error).toBeInstanceOf(constructor);
    if (secret) {
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  }
};

describe('Amazon Rekognition endpoint contract', () => {
  it('constructs only pinned standard service endpoints', () => {
    expect(buildAmazonRekognitionClassifierEndpoint('eu-central-1').href).toBe(
      'https://rekognition.eu-central-1.amazonaws.com/',
    );
    expect(
      buildAmazonRekognitionClassifierEndpoint('us-gov-west-1').href,
    ).toBe('https://rekognition.us-gov-west-1.amazonaws.com/');
    expect(isAmazonRekognitionClassifierRegion('eu-west-2')).toBe(true);
    expect(isAmazonRekognitionClassifierRegion('ca-central-1')).toBe(false);
  });

  it('rejects unsupported regions and endpoint injection attempts', () => {
    for (const value of [
      '',
      'ca-central-1',
      'localhost',
      'eu-central-1.evil.example',
      'https://rekognition.eu-central-1.amazonaws.com',
    ]) {
      expectConstantError(
        () => buildAmazonRekognitionClassifierEndpoint(value),
        AmazonRekognitionEndpointError,
      );
    }
  });
});

describe('Amazon Rekognition SigV4 contract', () => {
  it('matches a fixed service-scoped signing vector', () => {
    const request = buildAmazonRekognitionClassifierRequest(classifierInput());
    const signed = createAmazonRekognitionSignedRequest({
      request,
      region: 'eu-central-1',
      credentials,
      now: new Date('2026-08-02T12:34:56.000Z'),
    });

    expect(signed.url).toBe(
      'https://rekognition.eu-central-1.amazonaws.com/',
    );
    expect(signed.body).toEqual(request.body);
    expect(signed.headers).toEqual({
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-content-sha256':
        '090e1f898517672197875f025e40ef1345a97915a8822582189356bb49073d7e',
      'x-amz-date': '20260802T123456Z',
      'x-amz-target': 'RekognitionService.DetectModerationLabels',
      authorization:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20260802/eu-central-1/rekognition/aws4_request,SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-target,Signature=1340d94ba05d6b0612b049d86cc766cc3901511220efa89f1c3fbc1942737d27',
    });
    expect(signed.headers).not.toHaveProperty('host');
  });

  it('signs temporary security tokens without reflecting them elsewhere', () => {
    const sessionToken = 'temporary-session-token-value';
    const signed = createAmazonRekognitionSignedRequest({
      request: buildAmazonRekognitionClassifierRequest(classifierInput()),
      region: 'eu-west-1',
      credentials: { ...credentials, sessionToken },
      now: new Date('2026-08-02T12:34:56.000Z'),
    });

    expect(signed.headers['x-amz-security-token']).toBe(sessionToken);
    expect(signed.headers.authorization).toContain(
      'SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token;x-amz-target',
    );
    expect(signed.url).not.toContain(sessionToken);
  });

  it('rejects invalid credentials, dates, and request mutations', () => {
    const request = buildAmazonRekognitionClassifierRequest(classifierInput());
    const secret = 'secret-with-newline\nvalue';
    expectConstantError(
      () =>
        createAmazonRekognitionSignedRequest({
          request,
          region: 'eu-central-1',
          credentials: { ...credentials, secretAccessKey: secret },
          now: new Date('2026-08-02T12:34:56.000Z'),
        }),
      AmazonRekognitionSigningError,
      secret,
    );
    expectConstantError(
      () =>
        createAmazonRekognitionSignedRequest({
          request,
          region: 'eu-central-1',
          credentials,
          now: new Date(Number.NaN),
        }),
      AmazonRekognitionSigningError,
    );
    expectConstantError(
      () =>
        createAmazonRekognitionSignedRequest({
          request: { ...request, path: '/injected' as '/' },
          region: 'eu-central-1',
          credentials,
          now: new Date('2026-08-02T12:34:56.000Z'),
        }),
      AmazonRekognitionSigningError,
    );
  });
});
