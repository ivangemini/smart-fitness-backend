import { describe, expect, it, vi } from 'vitest';

import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { convergeCommittedDataAccessExportStorage } from '../src/privacy/data-access-export-storage-convergence.js';

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

const createStore = () => ({
  getOwnedArtifactByRequestReference: vi.fn(async () => null),
  getOwnedArtifact: vi.fn(async () => null),
  createOrReplayArtifact: vi.fn(),
  markArtifactAvailable: vi.fn(async () => null),
});

describe('data-access export convergence artifact builder seam', () => {
  it('uses the injected builder without requiring a second request reader or loader map', async () => {
    const artifactBuilder = vi.fn(async () => ({
      status: 'blocked' as const,
      code: 'committed_request_unavailable' as const,
    }));
    const store = createStore();
    const storage = createStorage();

    const result = await convergeCommittedDataAccessExportStorage({
      authenticatedUserId: '  owner-123  ',
      requestReference: '  request-123  ',
      artifactBuilder,
      store,
      storage,
    });

    expect(artifactBuilder).toHaveBeenCalledOnce();
    expect(artifactBuilder).toHaveBeenCalledWith({
      authenticatedUserId: 'owner-123',
      requestReference: 'request-123',
    });
    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_build_blocked',
      retryable: true,
    });
    expect(store.createOrReplayArtifact).not.toHaveBeenCalled();
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('fails closed when an injected builder throws before persistence or storage work', async () => {
    const artifactBuilder = vi.fn(async () => {
      throw new Error('snapshot unavailable');
    });
    const store = createStore();
    const storage = createStorage();

    const result = await convergeCommittedDataAccessExportStorage({
      authenticatedUserId: 'owner-123',
      requestReference: 'request-123',
      artifactBuilder,
      store,
      storage,
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_build_blocked',
      retryable: true,
    });
    expect(store.createOrReplayArtifact).not.toHaveBeenCalled();
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });
});
