import { z } from 'zod';

import { adminRoles } from '../../schema/admin-control-plane.js';

export const adminUsersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    query: z.string().trim().min(1).max(160).optional(),
    sort: z.enum(['newest', 'oldest']).default('newest'),
  })
  .strict();

export const adminUserParamsSchema = z
  .object({
    userId: z.string().uuid(),
  })
  .strict();

export const adminRoleAssignmentSchema = z
  .object({
    role: z.enum(adminRoles),
    active: z.boolean(),
  })
  .strict();

export const adminAuditQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict();

export const adminSuspensionSchema = z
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

export const adminFeatureFlagParamsSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_.-]{0,119}$/),
  })
  .strict();

export const adminFeatureFlagSchema = z
  .object({
    enabled: z.boolean(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict();