import { z } from 'zod';

export const SOCIAL_MEDIA_APPEAL_VERSION = 1 as const;

export const SOCIAL_MEDIA_APPEAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type SocialMediaAppealStatus =
  (typeof SOCIAL_MEDIA_APPEAL_STATUSES)[number];

export const SOCIAL_MEDIA_APPEAL_REASON_CODES = [
  'fitness_context_misclassified',
  'progress_photo_misclassified',
  'medical_or_recovery_context',
  'personal_data_corrected',
  'other',
] as const;
export type SocialMediaAppealReasonCode =
  (typeof SOCIAL_MEDIA_APPEAL_REASON_CODES)[number];

export const createSocialMediaAppealSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_APPEAL_VERSION),
    expectedStateVersion: z.number().int().positive(),
    idempotencyKey: z.string().trim().min(16).max(128),
    reasonCode: z.enum(SOCIAL_MEDIA_APPEAL_REASON_CODES),
    statement: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.reasonCode === 'other' && !input.statement?.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['statement'],
        message: 'A bounded statement is required for the other reason',
      });
    }
  });
export type CreateSocialMediaAppealInput = z.infer<
  typeof createSocialMediaAppealSchema
>;

export const socialMediaAppealDtoSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_APPEAL_VERSION),
    appealId: z.string().uuid(),
    assetId: z.string().uuid(),
    status: z.enum(SOCIAL_MEDIA_APPEAL_STATUSES),
    reasonCode: z.enum(SOCIAL_MEDIA_APPEAL_REASON_CODES),
    statement: z.string().min(1).max(500).nullable(),
    submittedStateVersion: z.number().int().positive(),
    reopenedStateVersion: z.number().int().positive(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
    resolvedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict()
  .refine(
    (appeal) =>
      appeal.reopenedStateVersion === appeal.submittedStateVersion + 1,
    {
      path: ['reopenedStateVersion'],
      message: 'Appeal state version mismatch',
    },
  );
export type SocialMediaAppealDto = z.infer<typeof socialMediaAppealDtoSchema>;
