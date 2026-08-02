import { z } from 'zod';

export const STRENGTH_AGENT_CONTEXT_SCHEMA_VERSION = 1 as const;
export const STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION =
  'strength-strategy-v1' as const;
export const STRENGTH_AGENT_PROMPT_VERSION =
  'strength-strategy-prompt-v1' as const;

export const canonicalStrengthRpeSchema = z.union([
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

const sourceSetSchema = z
  .object({
    id: z.string().uuid(),
    exerciseId: z.string().trim().min(1).max(160),
    exerciseName: z.string().trim().min(1).max(200),
    weight: z.number().finite().nonnegative().max(2_000),
    reps: z.number().int().min(1).max(100),
    actualRpe: canonicalStrengthRpeSchema.nullable(),
  })
  .strict();

const exerciseMetricSchema = z
  .object({
    exerciseId: z.string().trim().min(1).max(160),
    completedSets: z.number().int().nonnegative(),
    totalReps: z.number().int().nonnegative(),
    tonnage: z.number().finite().nonnegative(),
    maxEstimatedOneRepMax: z.number().finite().nonnegative().nullable(),
    averageActualRpe: z.number().finite().min(6).max(10).nullable(),
  })
  .strict();

export const strengthAgentContextSchema = z
  .object({
    schemaVersion: z.literal(STRENGTH_AGENT_CONTEXT_SCHEMA_VERSION),
    sourceSession: z
      .object({
        id: z.string().uuid(),
        revision: z.number().int().nonnegative().optional(),
        workoutTitle: z.string().trim().min(1).max(200).nullable(),
        finishedAt: z.string().datetime({ offset: true }),
        durationMinutes: z
          .number()
          .int()
          .min(1)
          .max(24 * 60)
          .nullable(),
        sets: z.array(sourceSetSchema).min(1).max(100),
      })
      .strict(),
    deterministicMetrics: z
      .object({
        previousTonnage: z.number().finite().nonnegative(),
        completedSets: z.number().int().positive(),
        totalReps: z.number().int().nonnegative(),
        averageActualRpe: z.number().finite().min(6).max(10).nullable(),
        byExercise: z.array(exerciseMetricSchema).min(1).max(50),
      })
      .strict(),
    policy: z
      .object({
        allowedExerciseIds: z
          .array(z.string().trim().min(1).max(160))
          .min(1)
          .max(50),
        maximumVolumeIncreasePercent: z
          .number()
          .finite()
          .nonnegative()
          .max(100),
        maximumWeightIncreasePercent: z
          .number()
          .finite()
          .nonnegative()
          .max(100),
        maximumWeightDecreasePercent: z
          .number()
          .finite()
          .nonnegative()
          .max(100),
        maximumRepsDelta: z.number().int().nonnegative().max(20),
        minimumTargetRpe: canonicalStrengthRpeSchema,
        maximumTargetRpe: canonicalStrengthRpeSchema,
      })
      .strict(),
  })
  .strict();

export const strengthAgentOutputSchema = z
  .object({
    schemaVersion: z.literal(STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION),
    sourceSessionId: z.string().uuid(),
    strategy: z.enum(['deload', 'maintain', 'progress']),
    sets: z
      .array(
        z
          .object({
            sourceSetId: z.string().uuid(),
            exerciseId: z.string().trim().min(1).max(160),
            exerciseName: z.string().trim().min(1).max(200),
            weight: z.number().finite().nonnegative().max(2_000),
            reps: z.number().int().min(1).max(100),
            targetRpe: canonicalStrengthRpeSchema,
            adjustment: z.enum(['decrease', 'maintain', 'increase']),
            rationaleCode: z.enum([
              'high_recorded_rpe',
              'low_recorded_rpe',
              'stable_performance',
              'volume_policy',
              'limited_rpe_data',
            ]),
          })
          .strict(),
      )
      .min(1)
      .max(100),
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
    dataQuality: z.enum(['sufficient', 'limited']),
    confidence: z.number().finite().min(0).max(1),
    userSummary: z.string().trim().min(1).max(500),
  })
  .strict();

export type StrengthAgentContext = z.infer<typeof strengthAgentContextSchema>;
export type StrengthAgentOutput = z.infer<typeof strengthAgentOutputSchema>;
