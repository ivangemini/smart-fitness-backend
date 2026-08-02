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
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import { createStrengthCoachOrchestrator } from './strength-coach-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const runId = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const baseTime = new Date('2026-07-22T12:00:00.000Z');

const createHarness = (setCount: number) => {
  let run: CoachRunRow | null = null;
  const agentRuns: CoachAgentRunRow[] = [];

  const createRun = vi.fn(
    async (input: CreateCoachRunInput): Promise<CoachRunRow> => {
      run = {
        id: runId,
        userId: input.userId,
        domain: input.domain,
        requestType: input.requestType,
        status: 'queued',
        idempotencyKey: input.idempotencyKey ?? null,
        requestData: input.requestData,
        contextSnapshot: null,
        result: null,
        error: null,
        policyVersions: input.policyVersions,
        requestedAt: input.requestedAt ?? baseTime,
        startedAt: null,
        completedAt: null,
        createdAt: input.requestedAt ?? baseTime,
        updatedAt: input.requestedAt ?? baseTime,
      };
      return run;
    },
  );

  const updateRun = vi.fn(
    async (input: UpdateCoachRunInput): Promise<CoachRunRow> => {
      if (!run) {
        throw new Error('Run was not created');
      }
      run = {
        ...run,
        status: input.status,
        ...(input.contextSnapshot === undefined
          ? {}
          : { contextSnapshot: input.contextSnapshot }),
        ...(input.result === undefined ? {} : { result: input.result }),
        ...(input.error === undefined ? {} : { error: input.error }),
        ...(input.startedAt === undefined
          ? {}
          : { startedAt: input.startedAt }),
        ...(input.completedAt === undefined
          ? {}
          : { completedAt: input.completedAt }),
        updatedAt: input.updatedAt ?? baseTime,
      };
      return run;
    },
  );

  const createAgentRun = vi.fn(
    async (input: CreateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const row: CoachAgentRunRow = {
        id: `44444444-4444-4444-8444-${String(input.sequence).padStart(12, '0')}`,
        coachRunId: input.coachRunId,
        userId: input.userId,
        sequence: input.sequence,
        agentName: input.agentName,
        status: input.status,
        policyVersion: input.policyVersion ?? null,
        inputSnapshot: input.inputSnapshot,
        output: null,
        error: null,
        startedAt: input.startedAt ?? null,
        completedAt: null,
        createdAt: input.startedAt ?? baseTime,
        updatedAt: input.startedAt ?? baseTime,
      };
      agentRuns.push(row);
      return row;
    },
  );

  const updateAgentRun = vi.fn(
    async (input: UpdateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const index = agentRuns.findIndex((agentRun) => agentRun.id === input.id);
      const existing = agentRuns[index];
      if (!existing) {
        throw new Error('Agent run was not created');
      }
      const updated: CoachAgentRunRow = {
        ...existing,
        status: input.status,
        ...(input.output === undefined ? {} : { output: input.output }),
        ...(input.error === undefined ? {} : { error: input.error }),
        ...(input.startedAt === undefined
          ? {}
          : { startedAt: input.startedAt }),
        ...(input.completedAt === undefined
          ? {}
          : { completedAt: input.completedAt }),
        updatedAt: input.updatedAt ?? baseTime,
      };
      agentRuns[index] = updated;
      return updated;
    },
  );

  const getWithAgents = vi.fn(async (): Promise<CoachRunWithAgents | null> =>
    run
      ? {
          run,
          agentRuns: [...agentRuns].sort(
            (left, right) => left.sequence - right.sequence,
          ),
        }
      : null,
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
    strengthContext: {
      listRecentCompletedSessions: vi.fn(async () => [
        {
          id: sessionId,
          startedAt: new Date('2026-07-22T10:00:00.000Z'),
          endedAt: new Date('2026-07-22T11:00:00.000Z'),
          durationMinutes: 60,
          notes: null,
          sessionData: { workoutId: 'push-a', workoutTitle: 'Push A' },
        },
      ]),
      getCompletedSessionById: vi.fn(async () => null),
      listSetsForSessions: vi.fn(async () =>
        Array.from({ length: setCount }, (_, index) => ({
          id: `55555555-5555-4555-8555-${String(index + 1).padStart(12, '0')}`,
          workoutSessionId: sessionId,
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: index,
          weight: 80,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: 8,
        })),
      ),
      getLatestWeight: vi.fn(async () => null),
    },
  } as unknown as RepositoryLayer;

  return {
    repositories,
    createRun,
    updateRun,
    createAgentRun,
    getState: () => ({ run, agentRuns }),
  };
};

describe('strength coach orchestrator', () => {
  it('persists a complete deterministic proposal pipeline in sequence', async () => {
    const harness = createHarness(3);
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'next_workout_proposal',
      idempotencyKey: 'strength-run-1',
    });

    expect(result.run.status).toBe('completed');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'strength-data-completeness',
      'strength-metrics',
      'mock-strength-proposal',
      'strength-guardrail',
    ]);
    expect(
      result.agentRuns.every((agentRun) => agentRun.status === 'completed'),
    ).toBe(true);
    expect(result.run.result).toEqual(
      expect.objectContaining({ kind: 'strength-next-workout-proposal' }),
    );

    const duplicate = await orchestrator.startRun(userId, {
      requestType: 'next_workout_proposal',
      idempotencyKey: 'strength-run-1',
    });
    expect(duplicate.run.id).toBe(runId);
    expect(harness.createRun).toHaveBeenCalledTimes(1);
  });

  it('persists a rejected run when the context is incomplete', async () => {
    const harness = createHarness(1);
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'session_review',
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns).toHaveLength(1);
    expect(result.agentRuns[0]?.agentName).toBe('strength-data-completeness');
    expect(result.run.result).toEqual(
      expect.objectContaining({ kind: 'strength-run-rejected' }),
    );
    expect(harness.updateRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'rejected' }),
    );
  });
});
