import { z } from 'zod';

const email = z.string().trim().email();
const password = z.string().min(8).max(200);
const accountDeletionRequestId = z.string().uuid();
const accountDeletionStatusSecret = z
  .string()
  .trim()
  .min(43)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const deviceShape = {
  deviceName: z.string().trim().min(1).max(160),
  platform: z.string().trim().min(1).max(32),
  appVersion: z.string().trim().min(1).max(64),
};

export const registerBodySchema = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(160).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
  ...deviceShape,
});

export const loginBodySchema = z.object({
  email,
  password,
  ...deviceShape,
});

export const refreshBodySchema = z.object({
  refreshToken: z.string().trim().min(1),
});

export const forgotPasswordBodySchema = z
  .object({
    email,
  })
  .strict();

export const resetPasswordBodySchema = z
  .object({
    token: z.string().trim().min(32).max(512),
    newPassword: password,
  })
  .strict();

export const changePasswordBodySchema = z
  .object({
    currentPassword: password,
    newPassword: password,
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current password',
  });

export const deleteAccountBodySchema = z
  .object({
    password,
    requestId: accountDeletionRequestId.optional(),
    statusSecret: accountDeletionStatusSecret.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (Boolean(value.requestId) === Boolean(value.statusSecret)) return;
    context.addIssue({
      code: 'custom',
      path: value.requestId ? ['statusSecret'] : ['requestId'],
      message: 'requestId and statusSecret must be supplied together',
    });
  });

export const accountDeletionStatusBodySchema = z
  .object({
    requestId: accountDeletionRequestId,
    statusSecret: accountDeletionStatusSecret,
  })
  .strict();

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type RefreshBody = z.infer<typeof refreshBodySchema>;
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;
export type AccountDeletionStatusBody = z.infer<
  typeof accountDeletionStatusBodySchema
>;
