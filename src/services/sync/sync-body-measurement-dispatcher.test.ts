import { describe, expect, it, vi } from 'vitest';

import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyBodyMeasurementOperation,
  isBodyMeasurementEntity,
  validateBodyMeasurementOperation,
} from './sync-body-measurement-dispatcher.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const entityId = '33333333-3333-4333-8333-333333333333';

const operation = (
  overrides: Partial<SyncOperationInput> = {},
): SyncOperationInput => ({
  entityType: 'bodyMeasurements',
  entityId,
  operationType: 'upsert',
  baseRevision: 0,
  idempotencyKey: 'body-measurement-sync-1',
  payload: {
    schemaVersion: 1,
    id: entityId,
    metric: 'waist',
    label: 'Waist',
    numericValue: 82.5,
    unit: 'cm',
    measuredAt: '2026-07-23T10:00:00.000Z',
    createdAt: '2026-07-23T10:00:00.000Z',
    updatedAt: '2026-07-23T11:00:00.000Z',
  },
  ...overrides,
});

const createRepositories = (existingUserId: string | null = null) => {
  const getById = vi
    .fn()
    .mockResolvedValue(
      existingUserId ? { id: entityId, userId: existingUserId } : null,
    );
  const upsert = vi.fn().mockResolvedValue({ id: entityId, userId });
  const softDelete = vi.fn().mockResolvedValue({ id: entityId, userId });
  const repositories = {
    bodyMeasurements: { getById, upsert, softDelete },
  } as unknown as RepositoryLayer;
  return { repositories, upsert, softDelete };
};

describe('body measurement sync dispatcher', () => {
  it('recognizes canonical and snake-case entity names', () => {
    expect(isBodyMeasurementEntity('bodyMeasurements')).toBe(true);
    expect(isBodyMeasurementEntity('body_measurements')).toBe(true);
    expect(isBodyMeasurementEntity('weightHistory')).toBe(false);
  });

  it('validates and materializes a typed measurement', async () => {
    const input = operation();
    expect(() => validateBodyMeasurementOperation(input)).not.toThrow();
    const { repositories, upsert } = createRepositories();

    await applyBodyMeasurementOperation(
      repositories,
      userId,
      deviceId,
      7,
      input,
      new Date('2026-07-23T12:00:00.000Z'),
    );

    expect(upsert).toHaveBeenCalledWith({
      id: entityId,
      userId,
      measuredAt: new Date('2026-07-23T10:00:00.000Z'),
      measurementType: 'waist',
      bodyPart: 'Waist',
      value: 82.5,
      unit: 'cm',
      deviceId,
      revision: 7,
      createdAt: new Date('2026-07-23T10:00:00.000Z'),
      updatedAt: new Date('2026-07-23T11:00:00.000Z'),
    });
  });

  it('rejects incompatible units and mismatched ids', () => {
    expect(() =>
      validateBodyMeasurementOperation(
        operation({
          payload: {
            ...operation().payload,
            metric: 'body_fat',
            unit: 'cm',
          },
        }),
      ),
    ).toThrow('Body fat measurements require percent units');

    expect(() =>
      validateBodyMeasurementOperation(
        operation({
          payload: {
            ...operation().payload,
            id: '44444444-4444-4444-8444-444444444444',
          },
        }),
      ),
    ).toThrow('Payload id does not match entityId');
  });

  it('enforces ownership and supports tombstones', async () => {
    const foreign = createRepositories('99999999-9999-4999-8999-999999999999');
    await expect(
      applyBodyMeasurementOperation(
        foreign.repositories,
        userId,
        deviceId,
        2,
        operation(),
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'SYNC_OWNERSHIP_VIOLATION' });

    const local = createRepositories(userId);
    await applyBodyMeasurementOperation(
      local.repositories,
      userId,
      deviceId,
      8,
      operation({ operationType: 'delete' }),
      new Date('2026-07-23T13:00:00.000Z'),
    );
    expect(local.softDelete).toHaveBeenCalledWith({
      id: entityId,
      userId,
      deviceId,
      revision: 8,
      deletedAt: new Date('2026-07-23T13:00:00.000Z'),
    });
  });
});
