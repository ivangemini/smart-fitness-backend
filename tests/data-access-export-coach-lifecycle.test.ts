import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { validateCoachExportRunStageLifecycle } from '../src/repositories/data-access-export-coach-lifecycle.js';

const requestedAt = new Date('2026-08-05T10:00:00.000Z');
const startedAt = new Date('2026-08-05T10:00:01.000Z');
const completedAt = new Date('2026-08-05T10:00:10.000Z');

const expectInvalid = (
  run: Parameters<typeof validateCoachExportRunStageLifecycle>[0],
  stages: Parameters<typeof validateCoachExportRunStageLifecycle>[1],
): void => {
  expect(() => {
    validateCoachExportRunStageLifecycle(run, stages);
  }).toThrow(ValidationRepositoryError);
};

describe('data access export Coach lifecycle validation', () => {
  it('accepts valid queued, running, and terminal histories', () => {
    expect(() =>
      validateCoachExportRunStageLifecycle(
        {
          status: 'queued',
          requestedAt,
          startedAt: null,
          completedAt: null,
        },
        [{ status: 'queued', startedAt: null, completedAt: null }],
      ),
    ).not.toThrow();

    expect(() =>
      validateCoachExportRunStageLifecycle(
        {
          status: 'running',
          requestedAt,
          startedAt,
          completedAt: null,
        },
        [
          {
            status: 'completed',
            startedAt: new Date('2026-08-05T10:00:02.000Z'),
            completedAt: new Date('2026-08-05T10:00:04.000Z'),
          },
          {
            status: 'running',
            startedAt: new Date('2026-08-05T10:00:05.000Z'),
            completedAt: null,
          },
          { status: 'queued', startedAt: null, completedAt: null },
        ],
      ),
    ).not.toThrow();

    expect(() =>
      validateCoachExportRunStageLifecycle(
        {
          status: 'completed',
          requestedAt,
          startedAt,
          completedAt,
        },
        [
          {
            status: 'completed',
            startedAt: new Date('2026-08-05T10:00:02.000Z'),
            completedAt: new Date('2026-08-05T10:00:09.000Z'),
          },
        ],
      ),
    ).not.toThrow();
  });

  it('rejects timestamp shapes inconsistent with the stage status', () => {
    const runningRun = {
      status: 'running' as const,
      requestedAt,
      startedAt,
      completedAt: null,
    };
    const queuedWithStart = {
      status: 'queued' as const,
      startedAt,
      completedAt: null,
    };
    const runningWithCompletion = {
      status: 'running' as const,
      startedAt,
      completedAt,
    };
    const terminalWithoutCompletion = {
      status: 'completed' as const,
      startedAt,
      completedAt: null,
    };

    expectInvalid(runningRun, [queuedWithStart]);
    expectInvalid(runningRun, [runningWithCompletion]);
    expectInvalid(runningRun, [terminalWithoutCompletion]);
  });

  it('rejects active or terminal stages under a queued run', () => {
    const activeStage = {
      status: 'running' as const,
      startedAt,
      completedAt: null,
    };
    expectInvalid(
      {
        status: 'queued',
        requestedAt,
        startedAt: null,
        completedAt: null,
      },
      [activeStage],
    );
  });

  it('rejects unfinished stages under a terminal run', () => {
    const activeStage = {
      status: 'running' as const,
      startedAt,
      completedAt: null,
    };
    expectInvalid(
      {
        status: 'completed',
        requestedAt,
        startedAt,
        completedAt,
      },
      [activeStage],
    );
  });

  it('rejects stages outside the parent run time window', () => {
    const run = {
      status: 'completed' as const,
      requestedAt,
      startedAt,
      completedAt,
    };
    const stageBeforeRun = {
      status: 'completed' as const,
      startedAt: new Date('2026-08-05T09:59:59.000Z'),
      completedAt: new Date('2026-08-05T10:00:02.000Z'),
    };
    const stageAfterRun = {
      status: 'completed' as const,
      startedAt: new Date('2026-08-05T10:00:02.000Z'),
      completedAt: new Date('2026-08-05T10:00:11.000Z'),
    };

    expectInvalid(run, [stageBeforeRun]);
    expectInvalid(run, [stageAfterRun]);
  });
});
