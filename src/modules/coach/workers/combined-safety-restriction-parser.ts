import type { CombinedSafetyRestriction } from './combined-coach-proposal.contract.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  return value.trim();
};

const readMovementPatterns = (value: unknown, field: string): string[] => {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  const patterns = value.map((item, index) =>
    readString(item, `${field}.${index}`),
  );
  return [...new Set(patterns)].sort();
};

export const readCombinedSafetyRestrictions = (
  value: unknown,
): CombinedSafetyRestriction[] => {
  if (!Array.isArray(value)) {
    throw new Error('Invalid combined proposal field: safety.restrictions');
  }

  const limitationIds = new Set<string>();
  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(
        `Invalid combined proposal field: safety.restrictions.${index}`,
      );
    }
    const limitationId = readString(
      item.limitationId,
      `safety.restrictions.${index}.limitationId`,
    );
    if (limitationIds.has(limitationId)) {
      throw new Error(
        'Combined Safety restrictions contain duplicate limitationId',
      );
    }
    limitationIds.add(limitationId);

    const action = item.action;
    if (
      action !== 'monitor' &&
      action !== 'reduce_load' &&
      action !== 'avoid_movement' &&
      action !== 'pause_training'
    ) {
      throw new Error(
        `Invalid combined proposal field: safety.restrictions.${index}.action`,
      );
    }
    const movementPatterns = readMovementPatterns(
      item.movementPatterns,
      `safety.restrictions.${index}.movementPatterns`,
    );
    if (action === 'avoid_movement' && movementPatterns.length === 0) {
      throw new Error(
        'Combined avoid_movement restriction requires movement patterns',
      );
    }
    const maximumLoadMultiplier = item.maximumLoadMultiplier;
    if (
      typeof maximumLoadMultiplier !== 'number' ||
      !Number.isFinite(maximumLoadMultiplier) ||
      maximumLoadMultiplier < 0 ||
      maximumLoadMultiplier > 1
    ) {
      throw new Error(
        `Invalid combined proposal field: safety.restrictions.${index}.maximumLoadMultiplier`,
      );
    }

    return {
      limitationId,
      action,
      movementPatterns,
      maximumLoadMultiplier,
    };
  });
};
