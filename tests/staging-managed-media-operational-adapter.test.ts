import { describe, expect, it, vi } from 'vitest';

import {
  createBoundedStagingSignedUploadTransport,
  createStagingManagedMediaOperationalAdapter,
  type StagingManagedMediaOperationalDependencies,
} from '../src/operations/staging-managed-media-operational-adapter.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const bytes = new Uint8Array([1, 2, 3, 4]);

const createInput = {
  schemaVersion: 1 as const,
  assetType: 'avatar' as const,
  mediaType: 'image/png' as const,
  byteSize: bytes.byteLength,
  idempotencyKey: 'synthetic-operational-idempotency-1',
};

const versionInput = {
  schemaVersion: 1 as const,
  expectedStateVersion: 1,
};

const createHarness = () => {
  const service = {
    createPrivateUpload: vi.fn().mockResolvedValue({ created: true }),
    completePrivateUpload: vi.fn().mockResolvedValue({ completed: true }),
    deleteOwnedAsset: vi.fn().mockResolvedValue({ deleted: true }),
  };
  const row = { internal: 'row' } as never;
  const repository = {
    getOwnedById: vi.fn().mockResolvedValue(row),
  };
  const ownerDto = { asset: 'owner-dto' };
  const dependencies: StagingManagedMediaOperationalDependencies = {
    createUploadService: vi.fn().mockReturnValue(service),
    createUploadRepository: vi.fn().mockReturnValue(repository),
    toOwnerAssetDto: vi.fn().mockReturnValue(ownerDto),
  };
  const verifyCapabilitiesDisabled = vi.fn().mockResolvedValue(true);
  const signedUploadTransport = vi.fn().mockResolvedValue(undefined);
  const db = { kind: 'db' } as never;
  const storage = { kind: 'storage' } as never;
  const imageValidator = { kind: 'validator' } as never;
  const delivery = { kind: 'delivery' } as never;

  const adapter = createStagingManagedMediaOperationalAdapter(
    {
      executionMode: 'staging_pre_enablement',
      db,
      syntheticOwnerId: ownerId,
      storage,
      imageValidator,
      delivery,
      verifyCapabilitiesDisabled,
      signedUploadTransport,
    },
    dependencies,
  );

  return {
    adapter,
    service,
    repository,
    dependencies,
    verifyCapabilitiesDisabled,
    signedUploadTransport,
    db,
    storage,
    imageValidator,
    delivery,
    ownerDto,
  };
};

describe('staging managed-media operational adapter', () => {
  it('binds every service and repository operation to one synthetic owner', async () => {
    const harness = createHarness();

    await expect(harness.adapter.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
    await expect(harness.adapter.createUpload(createInput)).resolves.toEqual({
      created: true,
    });
    await expect(
      harness.adapter.completeUpload(assetId, versionInput),
    ).resolves.toEqual({ completed: true });
    await expect(harness.adapter.getAsset(assetId)).resolves.toBe(
      harness.ownerDto,
    );
    await expect(
      harness.adapter.deleteAsset(assetId, versionInput),
    ).resolves.toEqual({ deleted: true });

    expect(harness.dependencies.createUploadService).toHaveBeenCalledWith({
      executionEnabled: true,
      db: harness.db,
      storage: harness.storage,
      imageValidator: harness.imageValidator,
      delivery: harness.delivery,
    });
    expect(harness.dependencies.createUploadRepository).toHaveBeenCalledWith(
      harness.db,
    );
    expect(harness.service.createPrivateUpload).toHaveBeenCalledWith(
      ownerId,
      createInput,
    );
    expect(harness.service.completePrivateUpload).toHaveBeenCalledWith(
      ownerId,
      assetId,
      versionInput,
    );
    expect(harness.repository.getOwnedById).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );
    expect(harness.dependencies.toOwnerAssetDto).toHaveBeenCalledTimes(1);
    expect(harness.service.deleteOwnedAsset).toHaveBeenCalledWith(
      ownerId,
      assetId,
      versionInput,
    );
    expect(harness.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(1);
  });

  it('passes the exact signed scope to the injected upload transport', async () => {
    const harness = createHarness();
    const signedInput = {
      method: 'PUT' as const,
      url: 'https://signed-upload.example.test/source?signature=private',
      headers: {
        'content-type': 'image/png',
        'content-length': String(bytes.byteLength),
        'x-provider-private': 'private-header',
      },
      bytes,
      timeoutMs: 1_000,
    };

    await harness.adapter.putSignedUpload(signedInput);

    expect(harness.signedUploadTransport).toHaveBeenCalledTimes(1);
    expect(harness.signedUploadTransport).toHaveBeenCalledWith(signedInput);
  });

  it('fails before service construction for a non-UUID synthetic owner', () => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.createUploadService).mockClear();
    vi.mocked(harness.dependencies.createUploadRepository).mockClear();

    expect(() =>
      createStagingManagedMediaOperationalAdapter(
        {
          executionMode: 'staging_pre_enablement',
          db: harness.db,
          syntheticOwnerId: 'not-a-user-id',
          storage: harness.storage,
          imageValidator: harness.imageValidator,
          verifyCapabilitiesDisabled: harness.verifyCapabilitiesDisabled,
        },
        harness.dependencies,
      ),
    ).toThrow();

    expect(harness.dependencies.createUploadService).not.toHaveBeenCalled();
    expect(harness.dependencies.createUploadRepository).not.toHaveBeenCalled();
  });

  it('fails closed when the synthetic owner asset is missing', async () => {
    const harness = createHarness();
    vi.mocked(harness.repository.getOwnedById).mockResolvedValueOnce(null);

    await expect(harness.adapter.getAsset(assetId)).rejects.toThrow(
      'Synthetic managed-media asset was not found',
    );
    expect(harness.dependencies.toOwnerAssetDto).not.toHaveBeenCalled();
  });
});

describe('bounded staging signed upload transport', () => {
  it('uses one exact PUT with redirect rejection and does not read the response body', async () => {
    const response = {
      status: 204,
      get body() {
        throw new Error('response body must not be read');
      },
    } as Response;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
    const transport = createBoundedStagingSignedUploadTransport(fetchImpl);
    const headers = {
      'content-type': 'image/png',
      'content-length': String(bytes.byteLength),
      'x-private-provider-header': 'private-value',
    };

    await expect(
      transport({
        method: 'PUT',
        url: 'https://signed-upload.example.test/source?signature=private',
        headers,
        bytes,
        timeoutMs: 1_000,
      }),
    ).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://signed-upload.example.test/source?signature=private',
      expect.objectContaining({
        method: 'PUT',
        headers,
        body: bytes,
        redirect: 'error',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('rejects a non-2xx response without retaining provider content', async () => {
    const response = {
      status: 403,
      get body() {
        throw new Error('provider-secret-response');
      },
    } as Response;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
    const transport = createBoundedStagingSignedUploadTransport(fetchImpl);

    await expect(
      transport({
        method: 'PUT',
        url: 'https://signed-upload.example.test/source?signature=private',
        headers: {
          'content-type': 'image/png',
          'content-length': String(bytes.byteLength),
        },
        bytes,
        timeoutMs: 1_000,
      }),
    ).rejects.toThrow('Signed staging upload failed');
  });

  it('aborts one in-flight request at the configured timeout', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new Error('aborted-private-request'));
            });
          }),
      );
      const transport = createBoundedStagingSignedUploadTransport(fetchImpl);
      const result = transport({
        method: 'PUT',
        url: 'https://signed-upload.example.test/source?signature=private',
        headers: {
          'content-type': 'image/png',
          'content-length': String(bytes.byteLength),
        },
        bytes,
        timeoutMs: 25,
      });
      const rejection = expect(result).rejects.toThrow(
        'aborted-private-request',
      );

      await vi.advanceTimersByTimeAsync(25);
      await rejection;
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
