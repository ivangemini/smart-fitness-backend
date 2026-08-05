import { ValidationRepositoryError } from '../lib/repository-errors.js';
import type { CoachRunStatus } from '../schema/coach/coach-runs.js';

type CoachExportLifecycleRun = {
  status: CoachRunStatus;
  requestedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
};

type CoachExportLifecycleStage = {
  status: CoachRunStatus;
  startedAt: Date | null;
  completedAt: Date | null;
};

const TERMINAL_STATUSES: readonly CoachRunStatus[] = [
  'completed',
  'rejected',
  'failed',
];

const invalidLifecycle = (field: string): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed Coach export history', { field });

const isTerminal = (status: CoachRunStatus): boolean =>
  TERMINAL_STATUSES.includes(status);

const validateStageStatusTimestamps = (
  stage: CoachExportLifecycleStage,
): void => {
  if (stage.status === 'queued') {
    if (stage.startedAt || stage.completedAt) {
      throw invalidLifecycle('stage.queuedTimestamps');
    }
    return;
  }

  if (stage.status === 'running') {
    if (!stage.startedAt || stage.completedAt) {
      throw invalidLifecycle('stage.runningTimestamps');
    }
    return;
  }

  if (!stage.startedAt || !stage.completedAt) {
    throw invalidLifecycle('stage.terminalTimestamps');
  }
};

export const validateCoachExportRunStageLifecycle = (
  run: CoachExportLifecycleRun,
  stages: readonly CoachExportLifecycleStage[],
): void => {
  const terminalRun = isTerminal(run.status);

  for (const stage of stages) {
    validateStageStatusTimestamps(stage);

    if (run.status === 'queued' && stage.status !== 'queued') {
      throw invalidLifecycle('stage.statusForQueuedRun');
    }
    if (terminalRun && !isTerminal(stage.status)) {
      throw invalidLifecycle('stage.statusForTerminalRun');
    }

    if (stage.startedAt) {
      if (stage.startedAt < run.requestedAt) {
        throw invalidLifecycle('stage.startedBeforeRequest');
      }
      if (run.startedAt && stage.startedAt < run.startedAt) {
        throw invalidLifecycle('stage.startedBeforeRun');
      }
      if (run.completedAt && stage.startedAt > run.completedAt) {
        throw invalidLifecycle('stage.startedAfterRun');
      }
    }

    if (
      stage.completedAt &&
      run.completedAt &&
      stage.completedAt > run.completedAt
    ) {
      throw invalidLifecycle('stage.completedAfterRun');
    }
  }
};
