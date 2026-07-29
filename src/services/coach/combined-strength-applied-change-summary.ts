import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type {
  CombinedCoachProposalReview,
  CombinedEffectiveStrengthSet,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import type { CoachRunWithAgents } from '../../repositories/index.js';

export const COMBINED_STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION =
  1 as const;

const canonicalRpeSchema = z.union([
  z.literal(6),
  z.literal(6.5),
  z.literal(7),
  z.literal(7.5),
  z.literal(8),
  z.literal(8.5),
  z.literal(9),
  z.literal(9.5),
  z.literal(10),
]);

const appliedSetSchema = z
  .object({
    exerciseName: z.string().trim().min(1).max(200),
    before: z
      .object({
        weight: z.number().finite().nonnegative().max(2_000),
        reps: z.number().int().min(1).max(100),
        actualRpe: canonicalRpeSchema.nullable(),
      })
      .strict(),
    after: z
      .object({
        proposedWeight: z.number().finite().nonnegative().max(2_000),
        maximumAllowedWeight: z.number().finite().nonnegative().max(2_000),
        effectiveWeight: z.number().finite().nonnegative().max(2_000),
        reps: z.number().int().min(1).max(100),
        targetRpe: canonicalRpeSchema,
      })
      .strict(),
    safetyAdjusted: z.boolean(),
    rationaleCode: z.enum([
      'strength_proposal_preserved',
      'safety_load_ceiling_applied',
    ]),
  })
  .strict();

export const combinedStrengthAppliedChangeSummarySchema = z
  .object({
    schemaVersion: z.literal(
      COMBINED_STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION,
    ),
    kind: z.literal('combined_strength_template'),
    sourceSessionRevision: z.number().int().nonnegative().nullable(),
    status: z.enum(['ready', 'modify']),
    loadMultiplier: z.number().finite().min(0).max(1),
    sets: z.array(appliedSetSchema).min(1).max(100),
    policyReferences: z
      .array(z.string().trim().min(1).max(80))
      .length(2),
  })
  .strict();

export type CombinedStrengthAppliedChangeSummary = z.infer<
  typeof combinedStrengthAppliedChangeSummarySchema
>;

type SourceSet = {
  id: string;
  exerciseName: string;
  weight: number;
  reps: number;
  actualRpe: number | null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const invalidSource = (field: string): AppError =>
  new AppError(
    409,
    'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
    `Combined Strength source has invalid ${field}`,
  );

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) {
    throw invalidSource(field);
  }
  return value.trim();
};

const readNumber = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw invalidSource(field);
  }
  return value;
};

const readPositiveInteger = (value: unknown, field: string): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw invalidSource(field);
  }
  return value as number;
};

const readActualRpe = (value: unknown): number | null => {
  if (value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 6 ||
    value > 10 ||
    !Number.isInteger(value * 2)
  ) {
    throw invalidSource('actual RPE');
  }
  return value;
};

const readSourceSets = (
  strength: CoachRunWithAgents,
  sourceSessionId: string,
): Map<string, SourceSet> => {
  const context = strength.run.contextSnapshot;
  if (!isRecord(context) || !Array.isArray(context.sessions)) {
    throw invalidSource('context');
  }
  const session = context.sessions.find(
    (item) => isRecord(item) && item.id === sourceSessionId,
  );
  if (!isRecord(session) || !Array.isArray(session.sets)) {
    throw invalidSource('session snapshot');
  }
  if (session.sets.length < 1 || session.sets.length > 100) {
    throw invalidSource('set collection');
  }

  return new Map(
    session.sets.map((item) => {
      if (!isRecord(item) || item.completed !== true) {
        throw invalidSource('completed source set');
      }
      const id = readString(item.id, 'set id');
      return [
        id,
        {
          id,
          exerciseName: readString(item.exerciseName, 'exercise name'),
          weight: readNumber(item.weight, 'weight'),
          reps: readPositiveInteger(item.reps, 'reps'),
          actualRpe: readActualRpe(item.actualRpe),
        },
      ] as const;
    }),
  );
};

const buildSet = (
  sourceSets: Map<string, SourceSet>,
  effectiveSet: CombinedEffectiveStrengthSet,
) => {
  const source = sourceSets.get(effectiveSet.sourceSetId);
  if (!source) throw invalidSource('set reference');
  if (source.exerciseName !== effectiveSet.exerciseName) {
    throw invalidSource('exercise name');
  }
  return {
    exerciseName: effectiveSet.exerciseName,
    before: {
      weight: source.weight,
      reps: source.reps,
      actualRpe: source.actualRpe,
    },
    after: {
      proposedWeight: effectiveSet.proposedWeight,
      maximumAllowedWeight: effectiveSet.maximumAllowedWeight,
      effectiveWeight: effectiveSet.effectiveWeight,
      reps: effectiveSet.reps,
      targetRpe: effectiveSet.targetRpe,
    },
    safetyAdjusted: effectiveSet.safetyAdjusted,
    rationaleCode: effectiveSet.safetyAdjusted
      ? ('safety_load_ceiling_applied' as const)
      : ('strength_proposal_preserved' as const),
  };
};

export const buildCombinedStrengthAppliedChangeSummary = (input: {
  strength: CoachRunWithAgents;
  review: CombinedCoachProposalReview;
  sourceSessionId: string;
  sourceSessionRevision?: number;
}): CombinedStrengthAppliedChangeSummary => {
  const effective = input.review.effectiveStrength;
  if (effective.status !== 'ready' && effective.status !== 'modify') {
    throw new AppError(
      409,
      'COACH_COMBINED_EFFECTIVE_STRENGTH_UNAVAILABLE',
      'Combined effective Strength change summary is unavailable',
    );
  }
  const sourceSets = readSourceSets(input.strength, input.sourceSessionId);
  return combinedStrengthAppliedChangeSummarySchema.parse({
    schemaVersion: COMBINED_STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION,
    kind: 'combined_strength_template',
    sourceSessionRevision: input.sourceSessionRevision ?? null,
    status: effective.status,
    loadMultiplier: effective.loadMultiplier,
    sets: effective.sets.map((set) => buildSet(sourceSets, set)),
    policyReferences: [input.review.policyVersion, effective.policyVersion],
  });
};
