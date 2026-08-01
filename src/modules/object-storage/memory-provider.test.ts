import { describe, expect, it } from 'vitest';

import { DeterministicMemoryObjectStorageProvider } from './memory-provider.js';

describe('DeterministicMemoryObjectStorageProvider', () => {
  it('binds a signed upload to private key, type, length, headers, and expiry', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const body = Buffer.from('private-image');
    const expiresAt = new Date('2026-08-02T00:10:00.000Z');
    const signed = await provider.createSignedPrivateUpload({
      objectKey: 'private/quarantine/v1/user/asset/source',
      contentType: 'image/jpeg',
      contentLength: body.length,
      expiresAt,
    });

    expect(signed).toMatchObject({
      method: 'PUT',
      headers: {
        'content-type': 'image/jpeg',
        'content-length': String(body.length),
        'x-smart-fitness-upload-scope': 'private-quarantine-v1',
      },
      expiresAt,
    });
    await provider.putSignedUpload(signed, body, {
      now: new Date('2026-08-02T00:09:00.000Z'),
    });
    const stored = await provider.getPrivateObject(
      'private/quarantine/v1/user/asset/source',
      body.length,
    );
    expect(stored?.body).toEqual(body);
    expect(stored?.metadata).toMatchObject({
      contentType: 'image/jpeg',
      contentLength: body.length,
    });
  });

  it('rejects modified headers, wrong length, expired grants, and non-private keys', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const signed = await provider.createSignedPrivateUpload({
      objectKey: 'private/quarantine/v1/user/asset/source',
      contentType: 'image/png',
      contentLength: 4,
      expiresAt: new Date('2026-08-02T00:10:00.000Z'),
    });

    await expect(
      provider.putSignedUpload(signed, Buffer.alloc(4), {
        headers: { ...signed.headers, 'content-type': 'image/jpeg' },
        now: new Date('2026-08-02T00:09:00.000Z'),
      }),
    ).rejects.toThrow('headers');
    await expect(
      provider.putSignedUpload(signed, Buffer.alloc(3), {
        now: new Date('2026-08-02T00:09:00.000Z'),
      }),
    ).rejects.toThrow('body length');
    await expect(
      provider.putSignedUpload(signed, Buffer.alloc(4), {
        now: new Date('2026-08-02T00:10:00.000Z'),
      }),
    ).rejects.toThrow('expired');
    await expect(
      provider.createSignedPrivateUpload({
        objectKey: 'public/assets/source',
        contentType: 'image/png',
        contentLength: 4,
        expiresAt: new Date('2026-08-02T00:10:00.000Z'),
      }),
    ).rejects.toThrow('private quarantine');
  });

  it('enforces bounded reads and idempotent private deletion', async () => {
    const provider = new DeterministicMemoryObjectStorageProvider();
    const objectKey = 'private/quarantine/v1/user/asset/source';
    const body = Buffer.alloc(8, 1);
    const signed = await provider.createSignedPrivateUpload({
      objectKey,
      contentType: 'image/png',
      contentLength: body.length,
      expiresAt: new Date('2026-08-02T00:10:00.000Z'),
    });
    await provider.putSignedUpload(signed, body, {
      now: new Date('2026-08-02T00:09:00.000Z'),
    });

    await expect(provider.getPrivateObject(objectKey, 7)).rejects.toThrow(
      'bounded read',
    );
    await provider.deletePrivateObject(objectKey);
    await provider.deletePrivateObject(objectKey);
    expect(provider.hasPrivateObject(objectKey)).toBe(false);
    expect(provider.deletedObjectKeys).toEqual([objectKey, objectKey]);
  });
});
