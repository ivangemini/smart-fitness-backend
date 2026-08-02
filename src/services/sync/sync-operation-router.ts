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
  applyBodyMeasurementOperation,
  isBodyMeasurementEntity,
  validateBodyMeasurementOperation,
} from './sync-body-measurement-dispatcher.js';
import {
  applyCustomExerciseOperation,
  isCustomExerciseEntity,
  validateCustomExerciseOperation,
} from './sync-custom-exercise-dispatcher.js';
import {
  applyMealTemplateOperation,
  isMealTemplateEntity,
  validateMealTemplateOperation,
} from './sync-meal-template-dispatcher.js';
import {
  applyNutritionLibraryOperation,
  isNutritionLibraryEntity,
  validateNutritionLibraryOperation,
} from './sync-nutrition-library-dispatcher.js';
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
  if (isBodyMeasurementEntity(operation.entityType)) {
    validateBodyMeasurementOperation(operation);
    return;
  }
  if (isCustomExerciseEntity(operation.entityType)) {
    validateCustomExerciseOperation(operation);
    return;
  }
  if (isMealTemplateEntity(operation.entityType)) {
    validateMealTemplateOperation(operation);
    return;
  }
  if (isNutritionLibraryEntity(operation.entityType)) {
    validateNutritionLibraryOperation(operation);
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
  if (isBodyMeasurementEntity(operation.entityType)) {
    await applyBodyMeasurementOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isCustomExerciseEntity(operation.entityType)) {
    await applyCustomExerciseOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isMealTemplateEntity(operation.entityType)) {
    await applyMealTemplateOperation(
      repositories,
      userId,
      deviceId,
      revision,
      operation,
      appliedAt,
    );
    return;
  }
  if (isNutritionLibraryEntity(operation.entityType)) {
    await applyNutritionLibraryOperation(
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
