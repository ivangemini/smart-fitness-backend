import { z } from 'zod';

export const socialNotificationListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

export const socialNotificationParamsSchema = z
  .object({ notificationId: z.string().uuid() })
  .strict();
