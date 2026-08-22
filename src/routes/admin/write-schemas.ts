import { z } from 'zod';

import { adminRoles } from '../../schema/admin-control-plane.js';
import { SOCIAL_MODERATION_REASON_CODES } from '../../schema/social-moderation-actions.js';
import {
  SOCIAL_MODERATION_HIDE_REASONS,
  SOCIAL_MODERATION_RESTORE_REASONS,
} from '../../schema/social-moderation-restrictions.js';
import { SOCIAL_REPORT_STATUSES } from '../../schema/social-reports.js';

export const adminWriteUserParamsSchema = z
  .object({ userId: z.string().uuid() })
  .strict();

export const adminWriteRoleAssignmentSchema = z
  .object({ role: z.enum(adminRoles), active: z.boolean() })
  .strict();

export const adminWriteAuditQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    actorRole: z.enum(adminRoles).optional(),
    outcome: z.enum(['succeeded', 'rejected', 'failed']).optional(),
    action: z.string().trim().min(1).max(160).optional(),
    targetType: z.string().trim().min(1).max(120).optional(),
    targetId: z.string().trim().min(1).max(200).optional(),
    requestId: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const adminWriteSuspensionSchema = z
  .object({
    suspended: z.boolean(),
    reasonCode: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_.:-]{0,63}$/)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.suspended && value.reasonCode === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reasonCode'],
        message: 'reasonCode is required when suspending an account',
      });
    }
  });

export const adminWriteFeatureFlagParamsSchema = z
  .object({ key: z.string().regex(/^[a-z][a-z0-9_.-]{0,119}$/) })
  .strict();

export const adminWriteFeatureFlagSchema = z
  .object({
    enabled: z.boolean(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const adminWriteSocialReportsQuerySchema = z
  .object({
    status: z.enum(SOCIAL_REPORT_STATUSES).default('received'),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export const adminWriteSocialReportParamsSchema = z
  .object({ reportId: z.string().uuid() })
  .strict();

export const adminWriteSocialTransitionSchema = z
  .object({
    toStatus: z.enum(SOCIAL_REPORT_STATUSES),
    reasonCode: z.enum(SOCIAL_MODERATION_REASON_CODES),
  })
  .strict();

export const adminWriteSocialRestrictionSchema = z.discriminatedUnion(
  'action',
  [
    z
      .object({
        action: z.literal('hide'),
        reason: z.enum(SOCIAL_MODERATION_HIDE_REASONS),
      })
      .strict(),
    z
      .object({
        action: z.literal('restore'),
        reason: z.enum(SOCIAL_MODERATION_RESTORE_REASONS),
      })
      .strict(),
  ],
);

export const adminWriteDeliveryJobsQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(25) })
  .strict();

export const adminWriteDeliveryJobParamsSchema = z
  .object({ jobId: z.string().uuid() })
  .strict();

export const adminWriteSyncConflictsQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(25) })
  .strict();

export const adminWriteSyncConflictParamsSchema = z
  .object({ conflictId: z.string().uuid() })
  .strict();

export const adminWriteSyncConflictResolutionSchema = z
  .object({
    expectedConflictRevision: z.number().int().nonnegative(),
    expectedRemoteRevision: z.number().int().positive(),
    choice: z.enum(['keep_local', 'keep_remote']),
  })
  .strict();

export const adminWritePrivacyQueueQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(25) })
  .strict();

export const adminWritePrivacyArtifactParamsSchema = z
  .object({ artifactReference: z.string().uuid() })
  .strict();

export const adminWritePrivacyDeletionParamsSchema = z
  .object({ requestId: z.string().uuid() })
  .strict();

export const adminWriteKnowledgeQueueQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(25) })
  .strict();

export const adminWriteKnowledgeVersionParamsSchema = z
  .object({ versionId: z.string().uuid() })
  .strict();

export const adminWriteKnowledgeReviewSchema = z
  .object({ decision: z.enum(['approve', 'reject']) })
  .strict();

export const adminWriteKnowledgeSourceParamsSchema = z
  .object({ sourceId: z.string().uuid() })
  .strict();

export const adminWriteKnowledgeSourceAllowlistSchema = z
  .object({ allowlisted: z.boolean() })
  .strict();
