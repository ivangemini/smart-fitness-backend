import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  createRepositoryLayer,
  type CoachRunWithAgents,
  type RepositoryLayer,
} from '../../repositories/index.js';
import {
  buildCoachRunInputSummary,
  COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION,
  type CoachRunInputSummary,
} from './coach-run-input-summary.js';
import {
  evaluateCombinedStrengthSourceTrust,
  evaluateNutritionSourceTrust,
  evaluateStandaloneStrengthSourceTrust,
  type CoachTrustApplication,
  type CoachTrustApplicationState,
} from './coach-run-source-trust.js';

export const COACH_RUN_TRUST_SCHEMA_VERSION = 1 as const;

export type CoachRunTrustState = {
  schemaVersion: typeof COACH_RUN_TRUST_SCHEMA_VERSION;
  overallState:
    | 'not_applicable'
    | CoachTrustApplicationState;
  applications: CoachTrustApplication[];
};

export type CoachRunTrustEnvelope = CoachRunWithAgents & {
  trust: CoachRunTrustState;
  inputSummary: CoachRunInputSummary;
};

export type CoachRunTrustService = {
  getRun(userId: string, runId: string): Promise<CoachRunTrustEnvelope>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() && value.trim().length <= 200
    ? value.trim()
    : null;

const readApplied = (value: unknown): boolean =>
  isRecord(value) && value.applied === true;

const unavailableApplication = (
  key: CoachTrustApplication['key'],
  sourceEntityType: CoachTrustApplication['sourceEntityType'],
): CoachTrustApplication => ({
  key,
  state: 'unavailable',
  sourceEntityType,
  proposalRevision: null,
  currentRevision: null,
});

const overallState = (
  applications: CoachTrustApplication[],
): CoachRunTrustState['overallState'] => {
  if (applications.length === 0) return 'not_applicable';
  if (applications.some((item) => item.state === 'stale')) return 'stale';
  if (applications.some((item) => item.state === 'unavailable')) {
    return 'unavailable';
  }
  if (applications.some((item) => item.state === 'current')) return 'current';
  return 'applied';
};

const buildTrust = (
  applications: CoachTrustApplication[],
): CoachRunTrustState => ({
  schemaVersion: COACH_RUN_TRUST_SCHEMA_VERSION,
  overallState: overallState(applications),
  applications,
});

const getApplicationsRecord = (
  result: Record<string, unknown>,
): Record<string, unknown> =>
  isRecord(result.applications) ? result.applications : {};

const isCombinedStrengthConfirmable = (
  review: Record<string, unknown>,
  applied: boolean,
): boolean => {
  if (applied) return true;
  const effective = review.effectiveStrength;
  return (
    isRecord(effective) &&
    (effective.status === 'ready' || effective.status === 'modify') &&
    readString(effective.sourceSessionId) !== null &&
    Array.isArray(effective.sets) &&
    effective.sets.length > 0 &&
    effective.requiresExplicitConfirmation === true &&
    effective.automaticApplication === false
  );
};

const isCombinedNutritionConfirmable = (
  review: Record<string, unknown>,
  applied: boolean,
): boolean => {
  if (applied) return true;
  const nutrition = review.nutrition;
  const reconciliation = review.nutritionReconciliation;
  return (
    isRecord(nutrition) &&
    nutrition.changed === true &&
    nutrition.requiresConfirmation === true &&
    isRecord(reconciliation) &&
    reconciliation.approvedForConfirmation === true &&
    reconciliation.requiresExplicitConfirmation === true &&
    reconciliation.automaticApplication === false
  );
};

const deriveStandaloneTrust = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
}): Promise<CoachTrustApplication[]> => {
  const { run } = input.runWithAgents;
  if (run.status !== 'completed' || !isRecord(run.result)) return [];

  if (
    run.domain === 'nutrition' &&
    (run.requestType === 'nutrition_target_proposal' ||
      run.requestType === 'nutrition_strategy_proposal')
  ) {
    return [
      await evaluateNutritionSourceTrust({
        repositories: input.repositories,
        userId: input.userId,
        runWithAgents: input.runWithAgents,
        key: 'proposal',
        applied: run.result.applied === true,
      }),
    ];
  }

  if (
    run.domain === 'strength' &&
    run.requestType === 'strength_strategy_proposal'
  ) {
    return [
      await evaluateStandaloneStrengthSourceTrust({
        repositories: input.repositories,
        userId: input.userId,
        runWithAgents: input.runWithAgents,
        applied: run.result.applied === true,
      }),
    ];
  }

  return [];
};

const deriveCombinedTrust = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
}): Promise<CoachTrustApplication[]> => {
  const result = input.runWithAgents.run.result;
  if (
    input.runWithAgents.run.status !== 'completed' ||
    !isRecord(result) ||
    result.kind !== 'combined-coach-proposal-review' ||
    !isRecord(result.review) ||
    !isRecord(result.childRunIds)
  ) {
    return [];
  }

  const applications = getApplicationsRecord(result);
  const effectiveApplied = readApplied(applications.effectiveStrength);
  const nutritionApplied = readApplied(applications.nutrition);
  const evaluateStrength = isCombinedStrengthConfirmable(
    result.review,
    effectiveApplied,
  );
  const evaluateNutrition = isCombinedNutritionConfirmable(
    result.review,
    nutritionApplied,
  );
  if (!evaluateStrength && !evaluateNutrition) return [];

  const strengthRunId = readString(result.childRunIds.strength);
  const nutritionRunId = readString(result.childRunIds.nutrition);
  const childEntries = await Promise.all([
    evaluateStrength && strengthRunId
      ? input.repositories.coachRuns.getWithAgents(strengthRunId, input.userId)
      : Promise.resolve(null),
    evaluateNutrition && nutritionRunId
      ? input.repositories.coachRuns.getWithAgents(nutritionRunId, input.userId)
      : Promise.resolve(null),
  ]);
  const [strengthRun, nutritionRun] = childEntries;
  const derived: CoachTrustApplication[] = [];

  if (evaluateStrength) {
    const effective = result.review.effectiveStrength;
    const sourceSessionId =
      isRecord(effective) ? readString(effective.sourceSessionId) : null;
    derived.push(
      strengthRun && sourceSessionId
        ? await evaluateCombinedStrengthSourceTrust({
            repositories: input.repositories,
            userId: input.userId,
            strengthRun,
            sourceSessionId,
            applied: effectiveApplied,
          })
        : unavailableApplication('effectiveStrength', 'workout_session'),
    );
  }

  if (evaluateNutrition) {
    derived.push(
      nutritionRun
        ? await evaluateNutritionSourceTrust({
            repositories: input.repositories,
            userId: input.userId,
            runWithAgents: nutritionRun,
            key: 'nutrition',
            applied: nutritionApplied,
          })
        : unavailableApplication('nutrition', 'nutrition_target'),
    );
  }

  return derived;
};

const deriveInputSummary = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
}): Promise<CoachRunInputSummary> => {
  try {
    return await buildCoachRunInputSummary(input);
  } catch {
    return {
      schemaVersion: COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION,
      sources: [],
    };
  }
};

export const createCoachRunTrustService = (
  db: Database,
  options: { repositories?: RepositoryLayer } = {},
): CoachRunTrustService => {
  const repositories = options.repositories ?? createRepositoryLayer(db);

  const getRun = async (
    userId: string,
    runId: string,
  ): Promise<CoachRunTrustEnvelope> => {
    const runWithAgents = await repositories.coachRuns.getWithAgents(
      runId,
      userId,
    );
    if (!runWithAgents) {
      throw new AppError(404, 'COACH_RUN_NOT_FOUND', 'Coach run was not found');
    }

    const [applications, inputSummary] = await Promise.all([
      runWithAgents.run.domain === 'combined'
        ? deriveCombinedTrust({ repositories, userId, runWithAgents })
        : deriveStandaloneTrust({ repositories, userId, runWithAgents }),
      deriveInputSummary({ repositories, userId, runWithAgents }),
    ]);
    return {
      ...runWithAgents,
      trust: buildTrust(applications),
      inputSummary,
    };
  };

  return { getRun };
};
