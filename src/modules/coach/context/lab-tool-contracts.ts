import { z } from 'zod';

export const COACH_LAB_TOOL_CONTRACT_VERSION = 1 as const;

export const COACH_LAB_EXPOSURE_POLICY = {
  scope: 'confirmed_structured_facts_only',
  rawDocumentIncluded: false,
  extractedTextIncluded: false,
  providerPayloadIncluded: false,
  treatmentMutationAllowed: false,
} as const;

export const coachLabSemanticStateSchema = z.enum([
  'unknown',
  'in_range',
  'borderline',
  'out_of_range',
  'significantly_out_of_range',
]);

export const coachLabReferenceIntervalSchema = z
  .object({
    low: z.number().finite().nullable(),
    high: z.number().finite().nullable(),
    unit: z.string().min(1).max(64),
  })
  .strict();

export const coachLabResultFactSchema = z
  .object({
    markerId: z.string().regex(/^[a-z0-9_]{1,128}$/u),
    value: z.number().finite(),
    unit: z.string().min(1).max(64),
    referenceInterval: coachLabReferenceIntervalSchema.nullable(),
    semanticState: coachLabSemanticStateSchema,
    collectedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type CoachLabResultFact = z.infer<typeof coachLabResultFactSchema>;

export const getLabResultsToolOutputSchema = z
  .object({
    version: z.literal(COACH_LAB_TOOL_CONTRACT_VERSION),
    results: z.array(coachLabResultFactSchema).max(100),
  })
  .strict();

export const getBiomarkerHistoryToolOutputSchema = z
  .object({
    version: z.literal(COACH_LAB_TOOL_CONTRACT_VERSION),
    markerId: z.string().regex(/^[a-z0-9_]{1,128}$/u),
    results: z.array(coachLabResultFactSchema).max(200),
  })
  .strict();

const abnormalCoachLabResultFactSchema = coachLabResultFactSchema
  .extend({
    semanticState: z.enum([
      'borderline',
      'out_of_range',
      'significantly_out_of_range',
    ]),
  })
  .strict();

export const getAbnormalBiomarkersToolOutputSchema = z
  .object({
    version: z.literal(COACH_LAB_TOOL_CONTRACT_VERSION),
    results: z.array(abnormalCoachLabResultFactSchema).max(100),
  })
  .strict();

export const coachLabPanelComparisonStateSchema = z.enum([
  'new',
  'stable',
  'classification_improved',
  'classification_worsened',
  'not_comparable',
]);

export const compareLabPanelsToolOutputSchema = z
  .object({
    version: z.literal(COACH_LAB_TOOL_CONTRACT_VERSION),
    previousCollectedAt: z.string().datetime({ offset: true }),
    currentCollectedAt: z.string().datetime({ offset: true }),
    items: z
      .array(
        z
          .object({
            markerId: z.string().regex(/^[a-z0-9_]{1,128}$/u),
            state: coachLabPanelComparisonStateSchema,
            previous: coachLabResultFactSchema.nullable(),
            current: coachLabResultFactSchema,
          })
          .strict(),
      )
      .max(500),
  })
  .strict();

export type GetLabResultsToolOutput = z.infer<
  typeof getLabResultsToolOutputSchema
>;
export type GetBiomarkerHistoryToolOutput = z.infer<
  typeof getBiomarkerHistoryToolOutputSchema
>;
export type GetAbnormalBiomarkersToolOutput = z.infer<
  typeof getAbnormalBiomarkersToolOutputSchema
>;
export type CompareLabPanelsToolOutput = z.infer<
  typeof compareLabPanelsToolOutputSchema
>;
