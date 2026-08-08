import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import type { ClaimedDataAccessExportCleanup } from '../src/repositories/data-access-export-cleanup-operation-repository.js';
import { DataAccessExportCleanupService } from '../src/services/data-access-export-cleanup/index.js';

const NOW = new Date('2026-08-08T14:00:00.000Z');
const ARTIFACT_ID = randomUUID();
const OPERATION_ID = randomUUID();
const ARTIFACT_REFERENCE = randomUUID();
const CLAIM_TOKEN = randomUUID();
const USER_ID = randomUUID();
const REQUEST_ID = randomUUID();

const createClaim = (
  state: ClaimedDataAccessExportCleanup['artifact']['state'] = 'available',
): ClaimedDataAccessExportCleanup => ({
  operation: {
    id: OPERATION_ID,
    artifactId: ARTIFACT_ID,
    status: 'claimed',
    dueAt: NOW,
    claimToken: CLAIM_TOKEN,
    claimLeaseExpiresAt: new Date(NOW.getTime() + 60_000),
    attemptCount: 1,
    lastErrorCode: null,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
  artifact: {
    id: ARTIFACT_ID,
    artifactReference: ARTIFACT_REFERENCE,
    userId: USER_ID,
    requestId: REQUEST_ID,
    deliverySchemaVersion: 1,
    objectKey: `private/data-access-export/v1/${ARTIFACT_REFERENCE}.json`,
    filename: 'smart-fitness-data-export.json',
    mediaType: 'application/json',
    byteLength: 32,
    sha256: 'a'.repeat(64),
    state,
    failureCode: null,
    stateVersion: 2,
    createdAt: new Date(NOW.getTime() - 60_000),
    expiresAt: NOW,
    availableAt: new Date(NOW.getTime() - 30_000),
    revokedAt: null,
    failedAt: null,
    deletedAt: state === 'deleted' ? NOW : null,
    updatedAt: NOW,
  },
});

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn().mockResolvedValue(undefined),
});

const createOperations = (claim: ClaimedDataAccessExportCleanup) => ({
  claimNextDue: vi.fn().mockResolvedValueOnce(claim).mockResolvedValue(null),
  releaseClaim: vi.fn().mockResolvedValue(true),
  completeClaimAfterStorageDeletion: vi.fn().mockResolvedValue(true),
});

describe('data-access export cleanup service', () => {
  it('records a retryable bounded failure when private storage deletion fails', async () => {
    const claim = createClaim();
    const storage = createStorage();
    vi.mocked(storage.deletePrivateObject).mockRejectedValueOnce(
      new Error('provider secret detail'),
    );
    const operations = createOperations(claim);
    const service = new DataAccessExportCleanupService(operations, storage, {
      now: () => NOW,
    });

    await expect(service.cleanupDueBatch(1)).resolves.toEqual({
      claimed: 1,
      completed: 0,
      failed: 1,
    });
    expect(operations.releaseClaim).toHaveBeenCalledWith({
      operation: claim.operation,
      claimToken: CLAIM_TOKEN,
      errorCode: 'DATA_ACCESS_EXPORT_PRIVATE_STORAGE_UNAVAILABLE',
      now: NOW,
    });
    expect(operations.completeClaimAfterStorageDeletion).not.toHaveBeenCalled();
  });

  it('marks durable deletion only after the private storage delete resolves', async () => {
    const claim = createClaim();
    const storage = createStorage();
    const callOrder: string[] = [];
    vi.mocked(storage.deletePrivateObject).mockImplementation(async () => {
      callOrder.push('storage');
    });
    const operations = createOperations(claim);
    operations.completeClaimAfterStorageDeletion.mockImplementation(
      async () => {
        callOrder.push('durable');
        return true;
      },
    );
    const service = new DataAccessExportCleanupService(operations, storage, {
      now: () => NOW,
    });

    await expect(service.cleanupDueBatch(1)).resolves.toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
    });
    expect(callOrder).toEqual(['storage', 'durable']);
    expect(operations.releaseClaim).not.toHaveBeenCalled();
  });

  it('leaves the claim for lease recovery when durable completion fails after byte deletion', async () => {
    const claim = createClaim();
    const storage = createStorage();
    const operations = createOperations(claim);
    operations.completeClaimAfterStorageDeletion.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    const service = new DataAccessExportCleanupService(operations, storage, {
      now: () => NOW,
    });

    await expect(service.cleanupDueBatch(1)).rejects.toThrow(
      'database unavailable',
    );
    expect(storage.deletePrivateObject).toHaveBeenCalledWith(
      claim.artifact.objectKey,
    );
    expect(operations.releaseClaim).not.toHaveBeenCalled();
  });

  it('does not repeat external deletion for an artifact already durably deleted', async () => {
    const claim = createClaim('deleted');
    const storage = createStorage();
    const operations = createOperations(claim);
    const service = new DataAccessExportCleanupService(operations, storage, {
      now: () => NOW,
    });

    await expect(service.cleanupDueBatch(1)).resolves.toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
    });
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
    expect(operations.completeClaimAfterStorageDeletion).toHaveBeenCalledWith(
      claim.operation,
      CLAIM_TOKEN,
      NOW,
    );
  });
});
