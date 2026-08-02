import { describe, expect, it, vi } from 'vitest';

import type { RepositoryDb } from '../db/repository.js';
import { SyncRepository, type CreateConflictInput } from './sync-repository.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';
const now = new Date('2026-07-29T12:00:00.000Z');

const input: CreateConflictInput = {
  userId,
  deviceId,
  entityType: 'nutritionTargets',
  entityId,
  conflictType: 'revision_mismatch',
  status: 'pending',
  baseRevision: 0,
  localRevision: 0,
  remoteRevision: 22,
  localPayload: { id: entityId, calories: 2400 },
  remotePayload: { id: entityId, calories: 2300 },
  resolvedPayload: null,
  resolutionStrategy: 'server_wins',
  reason: 'Entity base revision does not match the latest server revision',
  revision: 23,
};

const existingConflict = {
  id: '44444444-4444-4444-8444-444444444444',
  ...input,
  baseRevision: 0n,
  localRevision: 0n,
  remoteRevision: 22n,
  revision: 22n,
  detectedAt: now,
  resolvedAt: null,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: null,
};

describe('SyncRepository conflict replay', () => {
  it('returns the existing conflict when the unique insert is replayed', async () => {
    const returning = vi.fn(async () => []);
    const onConflictDoNothing = vi.fn(() => ({ returning }));
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const insert = vi.fn(() => ({ values }));

    const limit = vi.fn(async () => [existingConflict]);
    const where = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));

    const repository = new SyncRepository({
      insert,
      select,
    } as unknown as RepositoryDb);

    await expect(repository.createConflict(input)).resolves.toBe(
      existingConflict,
    );
    expect(insert).toHaveBeenCalledTimes(1);
    expect(onConflictDoNothing).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledTimes(1);
    expect(limit).toHaveBeenCalledWith(1);
  });
});
