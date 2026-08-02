import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  CreateCoachAgentRunInput,
  CreateCoachRunInput,
  RepositoryLayer,
  UpdateCoachAgentRunInput,
  UpdateCoachRunInput,
} from '../../repositories/index.js';
import type {
  RecoveryCheckInRow,
  UserLimitationRow,
} from '../../schema/fitness/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import { createSafetyRecoveryOrchestrator } from './safety-recovery-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const runId = '22222222-2222-4222-8222-222222222222';
const checkInId = '33333333-3333-4333-8333-333333333333';
const limitationId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-07-23T12:00:00.000Z');

const syncFields = {
  revision: 3n,
  deviceId: null,
  updatedBy: userId,
  deletedAt: null,
  createdAt: new Date('2026-07-23T08:00:00.000Z'),
  updatedAt: new Date('2026-07-23T08:00:00.000Z'),
};

const goodCheckIn: RecoveryCheckInRow = {
  id: checkInId,
  userId,
  recordedAt: new Date('2026-07-23T08:00:00.000Z'),
  sleepDurationHours: 8,
  sleepQuality: 4,
  fatigue: 2,
  soreness: 1,
  stress: 2,
  painInterference: 0,
  readiness: 4,
  notes: null,
  ...syncFields,
};

const pauseLimitation: UserLimitationRow = {
  id: limitationId,
  userId,
  kind: 'medical_restriction',
  bodyRegion: 'systemic',
  side: 'not_applicable',
  severity: 'severe',
  status: 'active',
  trainingImpact: 'pause_training',
  movementPatterns: [],
  onsetDate: new Date('2026-07-22T00:00:00.000Z'),
  resolvedDate: null,
  notes: null,
  ...syncFields,
};

const createHarness = (
  input: {
    limitations?: UserLimitationRow[];
    checkIns?: RecoveryCheckInRow[];
  } = {},
) => {
  let run: CoachRunRow | null = null;
  let agentRuns: CoachAgentRunRow[] = [];

  const createRun = vi.fn(
    async (value: CreateCoachRunInput): Promise<CoachRunRow> => {
      run = {
        id: runId,
        userId: value.userId,
        domain: value.domain,
        requestType: value.requestType,
        status: 'queued',
        idempotencyKey: value.idempotencyKey ?? null,
        requestData: value.requestData,
        contextSnapshot: null,
        result: null,
        error: null,
        policyVersions: value.policyVersions,
        requestedAt: value.requestedAt ?? now,
        startedAt: null,
        completedAt: null,
        createdAt: value.requestedAt ?? now,
        updatedAt: value.requestedAt ?? now,
      };
      return run;
    },
  );

  const updateRun = vi.fn(
    async (value: UpdateCoachRunInput): Promise<CoachRunRow> => {
      if (!run) throw new Error('Run was not created');
      run = {
        ...run,
        status: value.status,
        ...(value.contextSnapshot === undefined
          ? {}
          : { contextSnapshot: value.contextSnapshot }),
        ...(value.result === undefined ? {} : { result: value.result }),
        ...(value.error === undefined ? {} : { error: value.error }),
        ...(value.startedAt === undefined
          ? {}
          : { startedAt: value.startedAt }),
        ...(value.completedAt === undefined
          ? {}
          : { completedAt: value.completedAt }),
        updatedAt: value.updatedAt ?? now,
      };
      return run;
    },
  );

  const createAgentRun = vi.fn(
    async (value: CreateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const row: CoachAgentRunRow = {
        id: '55555555-5555-4555-8555-555555555555',
        coachRunId: value.coachRunId,
        userId: value.userId,
        sequence: value.sequence,
        agentName: value.agentName,
        status: value.status,
        policyVersion: value.policyVersion ?? null,
        inputSnapshot: value.inputSnapshot,
        output: null,
        error: null,
        startedAt: value.startedAt ?? null,
        completedAt: null,
        createdAt: value.startedAt ?? now,
        updatedAt: value.startedAt ?? now,
      };
      agentRuns.push(row);
      return row;
    },
  );

  const updateAgentRun = vi.fn(
    async (value: UpdateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const existing = agentRuns.find((item) => item.id === value.id);
      if (!existing) throw new Error('Agent run was not created');
      const updated: CoachAgentRunRow = {
        ...existing,
        status: value.status,
        ...(value.output === undefined ? {} : { output: value.output }),
        ...(value.error === undefined ? {} : { error: value.error }),
        ...(value.completedAt === undefined
          ? {}
          : { completedAt: value.completedAt }),
        updatedAt: value.updatedAt ?? now,
      };
      agentRuns = agentRuns.map((item) =>
        item.id === updated.id ? updated : item,
      );
      return updated;
    },
  );

  const getWithAgents = vi.fn(async (): Promise<CoachRunWithAgents | null> =>
    run ? { run, agentRuns: [...agentRuns] } : null,
  );

  const repositories = {
    coachRuns: {
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
      getWithAgents,
      findByIdempotencyKey: vi.fn(async (_userId: string, key: string) =>
        run?.idempotencyKey === key ? run : null,
      ),
    },
    userLimitations: {
      listActiveForUser: vi.fn(async () => input.limitations ?? []),
    },
    recoveryCheckIns: {
      listRecentForUser: vi.fn(async () => input.checkIns ?? [goodCheckIn]),
    },
  } as unknown as RepositoryLayer;

  return { repositories, createRun, createAgentRun };
};

describe('Safety Recovery orchestrator', () => {
  it('persists a ready deterministic review', async () => {
    const harness = createHarness();
    const orchestrator = createSafetyRecoveryOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      lookbackDays: 14,
      idempotencyKey: 'safety-review-1',
    });

    expect(result.run.status).toBe('completed');
    expect(result.run.domain).toBe('safety_recovery');
    expect(result.run.requestType).toBe('safety_recovery_review');
    expect(result.run.contextSnapshot).toEqual(
      expect.objectContaining({
        schemaVersion: 1,
        userId,
        summary: expect.objectContaining({ recoveryCheckInCount: 1 }),
      }),
    );
    expect(result.agentRuns).toHaveLength(1);
    expect(result.agentRuns[0]).toMatchObject({
      agentName: 'safety-recovery-readiness',
      status: 'completed',
      policyVersion: 'safety-recovery-readiness-v1',
    });
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'safety-recovery-review',
        readiness: expect.objectContaining({
          status: 'ready',
          recommendedLoadMultiplier: 1,
        }),
      }),
    );
  });

  it('rejects with typed input-required result when no check-in exists', async () => {
    const harness = createHarness({ checkIns: [] });
    const orchestrator = createSafetyRecoveryOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {});

    expect(result.run.status).toBe('rejected');
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'safety-recovery-run-rejected',
        reason: 'safety_recovery_input_required',
        readiness: expect.objectContaining({ status: 'needs_input' }),
      }),
    );
  });

  it('rejects an explicit pause-training limitation as a hard block', async () => {
    const harness = createHarness({ limitations: [pauseLimitation] });
    const orchestrator = createSafetyRecoveryOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {});

    expect(result.run.status).toBe('rejected');
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'safety-recovery-run-rejected',
        reason: 'safety_recovery_hard_block',
        readiness: expect.objectContaining({
          status: 'blocked',
          issues: expect.arrayContaining([
            expect.objectContaining({ code: 'LIMITATION_TRAINING_PAUSED' }),
          ]),
        }),
      }),
    );
  });

  it('returns the existing run for a repeated idempotency key', async () => {
    const harness = createHarness();
    const orchestrator = createSafetyRecoveryOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const first = await orchestrator.startRun(userId, {
      idempotencyKey: 'safety-review-idempotent',
    });
    const second = await orchestrator.startRun(userId, {
      idempotencyKey: 'safety-review-idempotent',
    });

    expect(second).toEqual(first);
    expect(harness.createRun).toHaveBeenCalledTimes(1);
    expect(harness.createAgentRun).toHaveBeenCalledTimes(1);
  });
});
