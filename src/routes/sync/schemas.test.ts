import { describe, expect, it } from 'vitest';

import {
  syncConflictResolutionBodySchema,
  syncConflictResolutionParamsSchema,
} from './schemas.js';

const deviceId = '22222222-2222-4222-8222-222222222222';
const conflictId = '55555555-5555-4555-8555-555555555555';

describe('sync conflict resolution route schemas', () => {
  it('accepts the bounded path and body contract', () => {
    expect(
      syncConflictResolutionParamsSchema.parse({ conflictId }),
    ).toEqual({ conflictId });
    expect(
      syncConflictResolutionBodySchema.parse({
        deviceId,
        expectedConflictRevision: 11,
        expectedRemoteRevision: 8,
        choice: 'keep_local',
        idempotencyKey: 'resolve:weight-history:delete',
      }),
    ).toEqual({
      deviceId,
      expectedConflictRevision: 11,
      expectedRemoteRevision: 8,
      choice: 'keep_local',
      idempotencyKey: 'resolve:weight-history:delete',
    });
  });

  it('rejects payload, identity, entity and target-revision injection', () => {
    expect(() =>
      syncConflictResolutionBodySchema.parse({
        deviceId,
        expectedConflictRevision: 11,
        expectedRemoteRevision: 8,
        choice: 'keep_remote',
        idempotencyKey: 'resolve:weight-history:remote',
        conflictId,
        userId: '11111111-1111-4111-8111-111111111111',
        entityType: 'weightHistory',
        entityId: '33333333-3333-4333-8333-333333333333',
        payload: { weight: 99 },
        revision: 12,
      }),
    ).toThrow();
  });

  it('rejects unsupported choices and invalid revisions', () => {
    expect(() =>
      syncConflictResolutionBodySchema.parse({
        deviceId,
        expectedConflictRevision: -1,
        expectedRemoteRevision: 0,
        choice: 'merge',
        idempotencyKey: 'resolve:invalid',
      }),
    ).toThrow();
  });
});
