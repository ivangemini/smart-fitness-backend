import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createDatabase } from '../db/client.js';
import {
  SOCIAL_MEDIA_REVIEW_ACTIONS,
  SOCIAL_MEDIA_REVIEW_REASON_CODES,
} from '../schema/social-media-review-actions.js';
import {
  createSocialMediaReviewService,
  SocialMediaReviewServiceError,
} from '../services/social-media-review/index.js';

const operatorIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/);

const listCommandSchema = z
  .object({
    command: z.literal('list'),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

const decideCommandSchema = z
  .object({
    command: z.literal('decide'),
    assetId: z.string().uuid(),
    expectedStateVersion: z.coerce.number().int().positive(),
    action: z.enum(SOCIAL_MEDIA_REVIEW_ACTIONS),
    operatorId: operatorIdSchema,
    reasonCode: z.enum(SOCIAL_MEDIA_REVIEW_REASON_CODES),
  })
  .strict();

export type SocialMediaReviewCliCommand =
  | z.infer<typeof listCommandSchema>
  | z.infer<typeof decideCommandSchema>;

const readFlags = (args: string[]): Map<string, string> => {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) {
      throw new Error('Every media review option requires one value');
    }
    const normalizedKey = key.slice(2);
    if (flags.has(normalizedKey)) {
      throw new Error(`Duplicate media review option: --${normalizedKey}`);
    }
    flags.set(normalizedKey, value);
  }
  return flags;
};

const rejectUnknownFlags = (
  flags: Map<string, string>,
  allowed: readonly string[],
): void => {
  for (const key of flags.keys()) {
    if (!allowed.includes(key)) {
      throw new Error(`Unknown media review option: --${key}`);
    }
  }
};

export const parseSocialMediaReviewCliArgs = (
  args: string[],
): SocialMediaReviewCliCommand => {
  const [command, ...optionArgs] = args;
  const flags = readFlags(optionArgs);
  if (command === 'list') {
    rejectUnknownFlags(flags, ['limit']);
    return listCommandSchema.parse({ command, limit: flags.get('limit') });
  }
  if (command === 'decide') {
    rejectUnknownFlags(flags, [
      'asset-id',
      'expected-state-version',
      'action',
      'operator-id',
      'reason',
    ]);
    return decideCommandSchema.parse({
      command,
      assetId: flags.get('asset-id'),
      expectedStateVersion: flags.get('expected-state-version'),
      action: flags.get('action'),
      operatorId: flags.get('operator-id'),
      reasonCode: flags.get('reason'),
    });
  }
  throw new Error('Expected `list` or `decide` media review command');
};

const requireDatabaseUrl = (env: NodeJS.ProcessEnv): string => {
  const value = env.DATABASE_URL?.trim();
  if (!value) throw new Error('DATABASE_URL is required');
  const parsed = new URL(value);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use postgres or postgresql');
  }
  return value;
};

export const runSocialMediaReviewCli = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<unknown> => {
  const command = parseSocialMediaReviewCliArgs(args);
  const { db, pool } = createDatabase(requireDatabaseUrl(env));
  try {
    const service = createSocialMediaReviewService(db);
    if (command.command === 'list') {
      return { assets: await service.list(command.limit) };
    }
    return { asset: await service.decide(command) };
  } finally {
    await pool.end();
  }
};

const main = async (): Promise<void> => {
  try {
    const result = await runSocialMediaReviewCli(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    const code =
      error instanceof SocialMediaReviewServiceError
        ? error.code
        : 'SOCIAL_MEDIA_REVIEW_CLI_ERROR';
    const message =
      error instanceof Error ? error.message : 'Media review command failed';
    process.stderr.write(`${JSON.stringify({ error: { code, message } })}\n`);
    process.exitCode = 1;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
