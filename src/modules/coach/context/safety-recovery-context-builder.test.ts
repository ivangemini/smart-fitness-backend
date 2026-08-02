import { describe, expect, it, vi } from 'vitest';

import type {
  RecoveryCheckInRow,
  UserLimitationRow,
} from '../../../schema/fitness/index.js';
import {
  buildSafetyRecoveryContext,
  type SafetyRecoveryContextReader,
} from './safety-recovery-context-builder.js';

const userId = '11111111-1111-4111-8111-111111111111';
const limitationId = '22222222-2222-4222-8222-222222222222';
const checkInId = '33333333-3333-4333-8333-333333333333';
const generatedAt = new Date('2026-07-23T12:00:00.000Z');

const syncFields = {
  revision: 4n,
  deviceId: null,
  updatedBy: userId,
  deletedAt: null,
  createdAt: new Date('2026-07-20T08:00:00.000Z'),
  updatedAt: new Date('2026-07-23T08:00:00.000Z'),
};

const limitation: UserLimitationRow = {
  id: limitationId,
  userId,
  kind: 'pain',
  bodyRegion: 'shoulder',
  side: 'right',
  severity: 'moderate',
  status: 'active',
  trainingImpact: 'avoid_movement',
  movementPatterns: ['vertical_push', 'overhead', 'overhead'],
  onsetDate: new Date('2026-07-20T00:00:00.000Z'),
  resolvedDate: null,
  notes: 'This raw note must not enter the Coach context.',
  ...syncFields,
};

const checkIn: RecoveryCheckInRow = {
  id: checkInId,
  userId,
  recordedAt: new Date('2026-07-23T07:30:00.000Z'),
  sleepDurationHours: 6.5,
  sleepQuality: 3,
  fatigue: 4,
  soreness: 2,
  stress: 3,
  painInterference: 1,
  readiness: 3,
  notes: 'Another raw note excluded from the Coach context.',
  ...syncFields,
};

describe('safety recovery context builder', () => {
  it('builds a deterministic context without raw free-text notes', async () => {
    const reader: SafetyRecoveryContextReader = {
      listActiveLimitations: vi.fn(async () => [limitation]),
      listRecentCheckIns: vi.fn(async () => [checkIn]),
    };

    const context = await buildSafetyRecoveryContext(
      reader,
      { userId, lookbackDays: 14 },
      generatedAt,
    );

    expect(context).toEqual({
      schemaVersion: 1,
      generatedAt: '2026-07-23T12:00:00.000Z',
      userId,
      period: {
        lookbackDays: 14,
        startInclusive: '2026-07-09T12:00:00.000Z',
        endInclusive: '2026-07-23T12:00:00.000Z',
      },
      summary: {
        activeLimitationCount: 1,
        pauseTrainingCount: 0,
        avoidMovementCount: 1,
        reduceLoadCount: 0,
        recoveryCheckInCount: 1,
        latestCheckInAt: '2026-07-23T07:30:00.000Z',
      },
      limitations: [
        {
          id: limitationId,
          kind: 'pain',
          bodyRegion: 'shoulder',
          side: 'right',
          severity: 'moderate',
          trainingImpact: 'avoid_movement',
          movementPatterns: ['overhead', 'vertical_push'],
          onsetDate: '2026-07-20',
          updatedAt: '2026-07-23T08:00:00.000Z',
          notesPresent: true,
        },
      ],
      recoveryCheckIns: [
        {
          id: checkInId,
          recordedAt: '2026-07-23T07:30:00.000Z',
          sleepDurationHours: 6.5,
          sleepQuality: 3,
          fatigue: 4,
          soreness: 2,
          stress: 3,
          painInterference: 1,
          readiness: 3,
          notesPresent: true,
        },
      ],
    });
    expect(JSON.stringify(context)).not.toContain('raw note');
    expect(reader.listRecentCheckIns).toHaveBeenCalledWith(
      userId,
      new Date('2026-07-09T12:00:00.000Z'),
      28,
    );
  });

  it('validates the requested lookback range', async () => {
    const reader: SafetyRecoveryContextReader = {
      listActiveLimitations: vi.fn(async () => []),
      listRecentCheckIns: vi.fn(async () => []),
    };

    await expect(
      buildSafetyRecoveryContext(
        reader,
        { userId, lookbackDays: 0 },
        generatedAt,
      ),
    ).rejects.toThrow('lookbackDays must be an integer from 1 to 31');
  });
});
