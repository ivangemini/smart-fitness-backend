import { z } from 'zod';

export const pushRegistrationBodySchema = z
  .object({
    deviceId: z.string().trim().min(1).max(160),
    platform: z.enum(['ios', 'android']),
    provider: z.enum(['apns', 'fcm']),
    token: z.string().trim().min(16).max(4096),
  })
  .strict();

export const pushRegistrationParamsSchema = z
  .object({
    deviceId: z.string().trim().min(1).max(160),
  })
  .strict();
