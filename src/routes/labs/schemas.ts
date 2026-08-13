import { z } from 'zod';

export const labDocumentParamsSchema = z.object({
  documentId: z.string().uuid(),
});

export const labDraftParamsSchema = labDocumentParamsSchema.extend({
  draftId: z.string().uuid(),
});

export const createLabDocumentUploadBodySchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mediaType: z.enum([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/heic',
  ]),
  byteSize: z
    .number()
    .int()
    .min(1)
    .max(25 * 1024 * 1024),
});

const labReferenceIntervalSchema = z
  .object({
    low: z.number().finite().optional(),
    high: z.number().finite().optional(),
    unit: z.string().trim().min(1).max(64),
  })
  .refine((value) => value.low !== undefined || value.high !== undefined, {
    message: 'Reference interval requires a lower or upper bound',
  })
  .refine(
    (value) =>
      value.low === undefined ||
      value.high === undefined ||
      value.low <= value.high,
    { message: 'Reference interval lower bound must not exceed upper bound' },
  )
  .transform((value) => ({
    ...(value.low === undefined ? {} : { low: value.low }),
    ...(value.high === undefined ? {} : { high: value.high }),
    unit: value.unit,
  }));

export const reviewLabDraftBodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept') }),
  z.object({ action: z.literal('exclude') }),
  z.object({
    action: z.literal('correct'),
    sourceLabel: z.string().trim().min(1).max(200),
    sourceValue: z.number().finite(),
    sourceUnit: z.string().trim().min(1).max(64),
    sourceReferenceText: z.string().trim().max(400).optional(),
    referenceInterval: labReferenceIntervalSchema.optional(),
  }),
]);

export const confirmLabDocumentBodySchema = z.object({
  collectedAt: z.string().datetime({ offset: true }),
});

export const labMarkerHistoryParamsSchema = z.object({
  markerId: z.string().regex(/^[a-z0-9_]{1,128}$/u),
});

export const labMarkerHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const labPanelComparisonQuerySchema = z.object({
  previousDocumentId: z.string().uuid(),
  currentDocumentId: z.string().uuid(),
});
