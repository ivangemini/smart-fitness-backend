import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import {
  applyDispatchedSyncEntityOperation,
  validateDispatchedSyncEntityOperation,
} from './sync-operation-dispatcher.js';
import {
  applySafetyRecoveryOperation,
  isSafetyRecoveryEntity,
  validateSafetyRecoveryOperation,
} from './safety-recovery-sync.js';
import {
  applyTrainingProgramOperation,
  isTrainingProgramEntity,
  validateTrainingProgramOperation,
} from './sync-training-program-dispatcher.js';

export const validateRoutedSyncEntityOperation = (
  operation: SyncOperationInput,
): void => {
  if (isSafetyRecoveryEntity(operation.entityType)) {
    validateSafetyRecoveryOperation(operation);
    return;
  }
  if (isTrainingProgramEntity(operation.entityType)) {
    validateTrainingProgramOperation(operation);
    return;
  }
  validateDispatchedSyncEntityOperation(operation);
};

export const applyRoutedSyncEntityOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  if (isSafetyRecoveryEntity(operation.entityType)) {
    await applySafetyRecoveryOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isTrainingProgramEntity(operation.entityType)) {
    await applyTrainingProgramOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  await applyDispatchedSyncEntityOperation(
    repositories,
    userId,
    deviceId,
    revision,
    operation,
    appliedAt,
  );
};
