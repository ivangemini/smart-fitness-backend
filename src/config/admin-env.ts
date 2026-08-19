import { z } from 'zod';

const parseBoolean = (value: unknown): boolean =>
  value === true || value === 'true' || value === '1';

const parseEmails = (value: unknown): string[] => {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
};

const adminEnvSchema = z.object({
  ADMIN_CONSOLE_ENABLED: z.preprocess(
    parseBoolean,
    z.boolean().default(false),
  ),
  ADMIN_USER_EMAILS: z.preprocess(
    parseEmails,
    z.array(z.string().email()).default([]),
  ),
});

export type AdminConfig = z.infer<typeof adminEnvSchema>;

export const readAdminConfig = (
  source: NodeJS.ProcessEnv = process.env,
): AdminConfig => adminEnvSchema.parse(source);
