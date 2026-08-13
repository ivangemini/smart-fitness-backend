import { describe, expect, it } from 'vitest';

import { NamespacedS3CompatiblePrivateObjectStorageProvider } from './namespaced-s3-compatible-provider.js';

const options = {
  endpointUrl: 'https://storage.example.test',
  region: 'test-region-1',
  bucket: 'private-test',
  credentials: {
    accessKeyId: 'access-key',
    secretAccessKey: 'secret-key',
  },
  timeoutMs: 1_000,
  now: () => new Date('2026-08-13T00:00:00.000Z'),
};

describe('NamespacedS3CompatiblePrivateObjectStorageProvider', () => {
  it('preserves the existing quarantine upload scope', async () => {
    const provider = new NamespacedS3CompatiblePrivateObjectStorageProvider(
      options,
    );
    const signed = await provider.createSignedPrivateUpload({
      objectKey: 'private/quarantine/v1/user/asset/source.jpg',
      contentType: 'image/jpeg',
      contentLength: 128,
      expiresAt: new Date('2026-08-13T00:10:00.000Z'),
    });

    expect(signed.headers['x-amz-meta-smart-fitness-upload-scope']).toBe(
      'private-quarantine-v1',
    );
  });

  it('signs Lab documents with a distinct private scope', async () => {
    const provider = new NamespacedS3CompatiblePrivateObjectStorageProvider(
      options,
    );
    const signed = await provider.createSignedPrivateUpload({
      objectKey:
        'private/labs/v1/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/source.pdf',
      contentType: 'application/pdf',
      contentLength: 256,
      expiresAt: new Date('2026-08-13T00:10:00.000Z'),
    });

    expect(signed.headers['x-amz-meta-smart-fitness-upload-scope']).toBe(
      'private-labs-v1',
    );
  });

  it('does not sign arbitrary managed private namespaces', async () => {
    const provider = new NamespacedS3CompatiblePrivateObjectStorageProvider(
      options,
    );

    await expect(
      provider.createSignedPrivateUpload({
        objectKey: 'private/data-access-export/v1/user/export.zip',
        contentType: 'application/zip',
        contentLength: 256,
        expiresAt: new Date('2026-08-13T00:10:00.000Z'),
      }),
    ).rejects.toThrow('outside signed private upload namespaces');
  });
});
