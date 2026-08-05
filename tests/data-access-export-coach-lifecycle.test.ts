import { describe, expect, it } from 'vitest';

import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { validateCoachExportRunStageLifecycle } from '../src/repositories/data-access-export-coach-lifecycle.js';

const requestedAt = new Date('2026-08-05T10:00:00.000Z');
const startedAt = new Date('2026-08-05T10:00:01.000Z');
const completedAt = new Date('2026-08-05T10:00:10.000Z');

const expectInvalid = (
  run: Parameters<typeof validateCoachExportRunStageLifecycle>[0],
  stages: Parameters<typeof validateCoachExportRunStageLifecycle>[1],
) =>
  expect(() => validateCoachExportRunStageLifecycle(run, stages)).toThrow(
    ValidationRepositoryError,
  );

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

    expectInvalid(runningRun, [
      { status: 'queued', startedAt, completedAt: null },
    ]);
    expectInvalid(runningRun, [
      { status: 'running', startedAt, completedAt },
    ]);
    expectInvalid(runningRun, [
      { status: 'completed', startedAt, completedAt: null },
    ]);
  });

  it('rejects active or terminal stages under a queued run', () => {
    expectInvalid(
      {
        status: 'queued',
        requestedAt,
        startedAt: null,
        completedAt: null,
      },
      [{ status: 'running', startedAt, completedAt: null }],
    );
  });

  it('rejects unfinished stages under a terminal run', () => {
    expectInvalid(
      {
        status: 'completed',
        requestedAt,
        startedAt,
        completedAt,
      },
      [{ status: 'running', startedAt, completedAt: null }],
    );
  });

  it('rejects stages outside the parent run time window', () => {
    const run = {
      status: 'completed' as const,
      requestedAt,
      startedAt,
      completedAt,
    };

    expectInvalid(run, [
      {
        status: 'completed',
        startedAt: new Date('2026-08-05T09:59:59.000Z'),
        completedAt: new Date('2026-08-05T10:00:02.000Z'),
      },
    ]);
    expectInvalid(run, [
      {
        status: 'completed',
        startedAt: new Date('2026-08-05T10:00:02.000Z'),
        completedAt: new Date('2026-08-05T10:00:11.000Z'),
      },
    ]);
  });
});
