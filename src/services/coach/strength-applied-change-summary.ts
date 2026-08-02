import { z } from 'zod';

import {
  canonicalStrengthRpeSchema,
  STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION,
  type StrengthAgentContext,
  type StrengthAgentOutput,
} from '../../modules/coach/agents/index.js';
import { STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION } from '../../modules/coach/workers/strength-strategy-guardrail.worker.js';

export const STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION = 1 as const;

const appliedSetSchema = z
  .object({
    exerciseName: z.string().trim().min(1).max(200),
    before: z
      .object({
        weight: z.number().finite().nonnegative().max(2_000),
        reps: z.number().int().min(1).max(100),
        actualRpe: canonicalStrengthRpeSchema.nullable(),
      })
      .strict(),
    after: z
      .object({
        weight: z.number().finite().nonnegative().max(2_000),
        reps: z.number().int().min(1).max(100),
        targetRpe: canonicalStrengthRpeSchema,
      })
      .strict(),
    adjustment: z.enum(['decrease', 'maintain', 'increase']),
    rationaleCode: z.enum([
      'high_recorded_rpe',
      'low_recorded_rpe',
      'stable_performance',
      'volume_policy',
      'limited_rpe_data',
    ]),
  })
  .strict();

export const strengthAppliedChangeSummarySchema = z
  .object({
    schemaVersion: z.literal(STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION),
    kind: z.literal('strength_template'),
    strategy: z.enum(['deload', 'maintain', 'progress']),
    sourceSessionRevision: z.number().int().nonnegative().nullable(),
    sets: z.array(appliedSetSchema).min(1).max(100),
    rationaleCodes: z
      .array(
        z.enum([
          'primary_session_continuity',
          'rpe_guided_progression',
          'volume_guardrail_applied',
          'limited_history',
        ]),
      )
      .min(1)
      .max(8),
    caveatCodes: z
      .array(
        z.enum([
          'requires_confirmation',
          'limitations_not_available',
          'equipment_not_verified',
          'rpe_data_incomplete',
        ]),
      )
      .min(1)
      .max(8),
    policyReferences: z
      .array(z.string().trim().min(1).max(80))
      .min(1)
      .max(8),
  })
  .strict();

export type StrengthAppliedChangeSummary = z.infer<
  typeof strengthAppliedChangeSummarySchema
>;

export const buildStrengthAppliedChangeSummary = (input: {
  context: StrengthAgentContext;
  proposal: StrengthAgentOutput;
  sourceSessionRevision?: number;
}): StrengthAppliedChangeSummary => {
  const sourceSets = new Map(
    input.context.sourceSession.sets.map((set) => [set.id, set] as const),
  );
  const sets = input.proposal.sets.map((proposedSet) => {
    const sourceSet = sourceSets.get(proposedSet.sourceSetId);
    if (!sourceSet) {
      throw new Error(
        'Strength applied change summary source set is unavailable',
      );
    }
    return {
      exerciseName: proposedSet.exerciseName,
      before: {
        weight: sourceSet.weight,
        reps: sourceSet.reps,
        actualRpe: sourceSet.actualRpe,
      },
      after: {
        weight: proposedSet.weight,
        reps: proposedSet.reps,
        targetRpe: proposedSet.targetRpe,
      },
      adjustment: proposedSet.adjustment,
      rationaleCode: proposedSet.rationaleCode,
    };
  });

  return strengthAppliedChangeSummarySchema.parse({
    schemaVersion: STRENGTH_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION,
    kind: 'strength_template',
    strategy: input.proposal.strategy,
    sourceSessionRevision:
      input.sourceSessionRevision ?? input.context.sourceSession.revision ?? null,
    sets,
    rationaleCodes: input.proposal.rationaleCodes,
    caveatCodes: input.proposal.caveatCodes,
    policyReferences: [
      STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION,
      STRENGTH_STRATEGY_GUARDRAIL_POLICY_VERSION,
    ],
  });
};
