import { AppError } from '../../lib/errors.js';
import {
  STRENGTH_AGENT_NAME,
  strengthAgentContextSchema,
} from '../../modules/coach/agents/index.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import {
  resolveCurrentCombinedStrengthSourceRevision,
} from './combined-strength-source-provenance.js';
import {
  resolveCurrentStrengthSourceRevision,
} from './strength-source-provenance.js';

export type CoachTrustApplicationKey =
  | 'proposal'
  | 'nutrition'
  | 'effectiveStrength';
export type CoachTrustSourceEntityType =
  | 'nutrition_target'
  | 'workout_session';
export type CoachTrustApplicationState =
  | 'current'
  | 'stale'
  | 'unavailable'
  | 'applied';

export type CoachTrustApplication = {
  key: CoachTrustApplicationKey;
  state: CoachTrustApplicationState;
  sourceEntityType: CoachTrustSourceEntityType;
  proposalRevision: number | null;
  currentRevision: number | null;
};

type NutritionTargets = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

type NutritionSource = {
  targetId: string;
  revision: number;
  targets: NutritionTargets;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown): string => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) {
    throw new Error('Invalid Coach source string');
  }
  return value.trim();
};

const readRevision = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Invalid Coach source revision');
  }
  return value;
};

const readTargets = (value: unknown): NutritionTargets => {
  if (!isRecord(value)) throw new Error('Invalid Coach nutrition targets');
  const fields = ['calories', 'protein', 'carbs', 'fats'] as const;
  const parsed = Object.fromEntries(
    fields.map((field) => {
      const item = value[field];
      if (
        typeof item !== 'number' ||
        !Number.isSafeInteger(item) ||
        item < 0 ||
        (field === 'calories' && item < 1)
      ) {
        throw new Error('Invalid Coach nutrition target value');
      }
      return [field, item];
    }),
  );
  return parsed as NutritionTargets;
};

const targetsEqual = (
  left: NutritionTargets,
  right: NutritionTargets,
): boolean =>
  left.calories === right.calories &&
  left.protein === right.protein &&
  left.carbs === right.carbs &&
  left.fats === right.fats;

const readNutritionSource = (
  runWithAgents: CoachRunWithAgents,
): NutritionSource => {
  const result = runWithAgents.run.result;
  if (!isRecord(result)) throw new Error('Invalid Coach nutrition result');
  if (result.kind === 'nutrition-target-proposal') {
    if (!isRecord(result.proposal)) {
      throw new Error('Invalid Coach nutrition proposal');
    }
    return {
      targetId: readString(result.targetId),
      revision: readRevision(result.targetRevision),
      targets: readTargets(result.proposal.currentTargets),
    };
  }
  if (result.kind === 'nutrition-strategy-proposal') {
    const snapshot = runWithAgents.run.contextSnapshot;
    if (!isRecord(snapshot) || !isRecord(snapshot.target)) {
      throw new Error('Invalid Coach nutrition context');
    }
    return {
      targetId: readString(snapshot.target.id),
      revision: readRevision(snapshot.target.revision),
      targets: {
        calories: readRevision(snapshot.target.calories),
        protein: readRevision(snapshot.target.protein),
        carbs: readRevision(snapshot.target.carbs),
        fats: readRevision(snapshot.target.fats),
      },
    };
  }
  throw new Error('Coach run has no confirmable nutrition source');
};

const unavailable = (
  key: CoachTrustApplicationKey,
  sourceEntityType: CoachTrustSourceEntityType,
  proposalRevision: number | null = null,
): CoachTrustApplication => ({
  key,
  state: 'unavailable',
  sourceEntityType,
  proposalRevision,
  currentRevision: null,
});

const readCurrentRevisionFromError = (error: unknown): number | null => {
  if (!(error instanceof AppError) || !isRecord(error.details)) return null;
  const value = error.details.currentRevision;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
};

const mapSourceError = (
  error: unknown,
  key: CoachTrustApplicationKey,
  sourceEntityType: CoachTrustSourceEntityType,
  proposalRevision: number | null,
): CoachTrustApplication => {
  if (
    error instanceof AppError &&
    (error.code === 'COACH_SOURCE_SESSION_STALE' ||
      error.code === 'COACH_TARGET_STALE')
  ) {
    return {
      key,
      state: 'stale',
      sourceEntityType,
      proposalRevision,
      currentRevision: readCurrentRevisionFromError(error),
    };
  }
  return unavailable(key, sourceEntityType, proposalRevision);
};

export const evaluateNutritionSourceTrust = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
  key: CoachTrustApplicationKey;
  applied: boolean;
}): Promise<CoachTrustApplication> => {
  let source: NutritionSource;
  try {
    source = readNutritionSource(input.runWithAgents);
  } catch {
    return unavailable(input.key, 'nutrition_target');
  }
  if (input.applied) {
    return {
      key: input.key,
      state: 'applied',
      sourceEntityType: 'nutrition_target',
      proposalRevision: source.revision,
      currentRevision: null,
    };
  }

  const current = await input.repositories.nutritionTargets.getById(
    source.targetId,
  );
  if (!current || current.userId !== input.userId || current.deletedAt) {
    return unavailable(input.key, 'nutrition_target', source.revision);
  }
  const currentRevision = Number(current.revision);
  if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
    return unavailable(input.key, 'nutrition_target', source.revision);
  }
  const currentTargets: NutritionTargets = {
    calories: current.calories,
    protein: current.proteinGrams,
    carbs: current.carbsGrams,
    fats: current.fatGrams,
  };
  return {
    key: input.key,
    state:
      currentRevision === source.revision &&
      targetsEqual(currentTargets, source.targets)
        ? 'current'
        : 'stale',
    sourceEntityType: 'nutrition_target',
    proposalRevision: source.revision,
    currentRevision,
  };
};

export const evaluateStandaloneStrengthSourceTrust = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
  applied: boolean;
}): Promise<CoachTrustApplication> => {
  const key: CoachTrustApplicationKey = 'proposal';
  const agentRun = input.runWithAgents.agentRuns.find(
    (item) =>
      item.agentName === STRENGTH_AGENT_NAME && item.status === 'completed',
  );
  if (!agentRun || !isRecord(input.runWithAgents.run.result)) {
    return unavailable(key, 'workout_session');
  }

  let context;
  let proposalSourceSessionId: string;
  try {
    context = strengthAgentContextSchema.parse(agentRun.inputSnapshot);
    const proposal = input.runWithAgents.run.result.proposal;
    if (!isRecord(proposal)) throw new Error('Invalid Strength proposal');
    proposalSourceSessionId = readString(proposal.sourceSessionId);
  } catch {
    return unavailable(key, 'workout_session');
  }
  const proposalRevision = context.sourceSession.revision ?? null;
  if (input.applied) {
    return {
      key,
      state: 'applied',
      sourceEntityType: 'workout_session',
      proposalRevision,
      currentRevision: null,
    };
  }

  try {
    const currentRevision = await resolveCurrentStrengthSourceRevision({
      repositories: input.repositories,
      userId: input.userId,
      context,
      proposalSourceSessionId,
    });
    return {
      key,
      state: 'current',
      sourceEntityType: 'workout_session',
      proposalRevision,
      currentRevision,
    };
  } catch (error) {
    return mapSourceError(
      error,
      key,
      'workout_session',
      proposalRevision,
    );
  }
};

export const evaluateCombinedStrengthSourceTrust = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  strengthRun: CoachRunWithAgents;
  sourceSessionId: string;
  applied: boolean;
}): Promise<CoachTrustApplication> => {
  const key: CoachTrustApplicationKey = 'effectiveStrength';
  let proposalRevision: number | null = null;
  try {
    const snapshot = input.strengthRun.run.contextSnapshot;
    if (isRecord(snapshot) && Array.isArray(snapshot.sessions)) {
      const source = snapshot.sessions.find(
        (item) => isRecord(item) && item.id === input.sourceSessionId,
      );
      if (isRecord(source) && source.revision !== undefined) {
        proposalRevision = readRevision(source.revision);
      }
    }
  } catch {
    proposalRevision = null;
  }
  if (input.applied) {
    return {
      key,
      state: 'applied',
      sourceEntityType: 'workout_session',
      proposalRevision,
      currentRevision: null,
    };
  }

  try {
    const currentRevision =
      await resolveCurrentCombinedStrengthSourceRevision({
        repositories: input.repositories,
        userId: input.userId,
        strength: input.strengthRun,
        sourceSessionId: input.sourceSessionId,
      });
    return {
      key,
      state: 'current',
      sourceEntityType: 'workout_session',
      proposalRevision,
      currentRevision,
    };
  } catch (error) {
    return mapSourceError(
      error,
      key,
      'workout_session',
      proposalRevision,
    );
  }
};
