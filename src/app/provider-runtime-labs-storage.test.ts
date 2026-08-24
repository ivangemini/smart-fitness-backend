import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import {
  NamespacedS3CompatiblePrivateObjectStorageProvider,
} from '../modules/object-storage/index.js';
import { createProviderRuntime } from './provider-runtime.js';

const storageConfig: Partial<AppConfig> = {
  NODE_ENV: 'production',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'garage',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'smart-fitness-private',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
};

describe('production Labs private storage composition', () => {
  it('uses the namespaced provider and signs the Labs upload scope', async () => {
    const runtime = createProviderRuntime(storageConfig);
    const provider = runtime.objectStorageProvider;

    expect(provider).toBeInstanceOf(
      NamespacedS3CompatiblePrivateObjectStorageProvider,
    );
    expect(provider).toBeDefined();

    const signed = await provider!.createSignedPrivateUpload({
      objectKey:
        'private/labs/v1/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/source.pdf',
      contentType: 'application/pdf',
      contentLength: 256,
      expiresAt: new Date(Date.now() + 5 * 60_000),
    });

    expect(signed.headers['x-amz-meta-smart-fitness-upload-scope']).toBe(
      'private-labs-v1',
    );
    expect(signed.url).toContain(
      '/smart-fitness-private/private/labs/v1/11111111-1111-4111-8111-111111111111/',
    );
  });
});
