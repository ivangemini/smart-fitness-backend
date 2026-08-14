import { z } from 'zod';

const deviceIdSchema = z.string().trim().min(1).max(160);
const tokenSchema = z.string().trim().min(16).max(4096);

export const pushRegistrationBodySchema = z.discriminatedUnion('platform', [
  z
    .object({
      deviceId: deviceIdSchema,
      platform: z.literal('ios'),
      provider: z.literal('apns'),
      token: tokenSchema,
    })
    .strict(),
  z
    .object({
      deviceId: deviceIdSchema,
      platform: z.literal('android'),
      provider: z.literal('fcm'),
      token: tokenSchema,
    })
    .strict(),
]);

export const pushRegistrationParamsSchema = z
  .object({
    deviceId: deviceIdSchema,
  })
  .strict();
