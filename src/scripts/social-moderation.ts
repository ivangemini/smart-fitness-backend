import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createDatabase } from '../db/client.js';
import {
  SOCIAL_MODERATION_REASON_CODES,
  type SocialModerationReasonCode,
} from '../schema/social-moderation-actions.js';
import {
  SOCIAL_REPORT_STATUSES,
  type SocialReportStatus,
} from '../schema/social-reports.js';
import {
  createSocialModerationService,
  SocialModerationServiceError,
} from '../services/social-moderation/index.js';

const listCommandSchema = z
  .object({
    command: z.literal('list'),
    status: z.enum(SOCIAL_REPORT_STATUSES).default('received'),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

const transitionCommandSchema = z
  .object({
    command: z.literal('transition'),
    reportId: z.string().uuid(),
    toStatus: z.enum(SOCIAL_REPORT_STATUSES),
    operatorId: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/),
    reasonCode: z.enum(SOCIAL_MODERATION_REASON_CODES),
  })
  .strict();

export type SocialModerationCliCommand =
  | {
      command: 'list';
      status: SocialReportStatus;
      limit: number;
    }
  | {
      command: 'transition';
      reportId: string;
      toStatus: SocialReportStatus;
      operatorId: string;
      reasonCode: SocialModerationReasonCode;
    };

const readFlags = (args: string[]): Map<string, string> => {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) {
      throw new Error('Every moderation option requires one value');
    }
    const normalizedKey = key.slice(2);
    if (flags.has(normalizedKey)) {
      throw new Error(`Duplicate moderation option: --${normalizedKey}`);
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
      throw new Error(`Unknown moderation option: --${key}`);
    }
  }
};

export const parseSocialModerationCliArgs = (
  args: string[],
): SocialModerationCliCommand => {
  const [command, ...optionArgs] = args;
  const flags = readFlags(optionArgs);

  if (command === 'list') {
    rejectUnknownFlags(flags, ['status', 'limit']);
    return listCommandSchema.parse({
      command,
      status: flags.get('status'),
      limit: flags.get('limit'),
    });
  }

  if (command === 'transition') {
    rejectUnknownFlags(flags, [
      'report-id',
      'to-status',
      'operator-id',
      'reason',
    ]);
    return transitionCommandSchema.parse({
      command,
      reportId: flags.get('report-id'),
      toStatus: flags.get('to-status'),
      operatorId: flags.get('operator-id'),
      reasonCode: flags.get('reason'),
    });
  }

  throw new Error(
    'Expected `list` or `transition` moderation command',
  );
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

export const runSocialModerationCli = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<unknown> => {
  const command = parseSocialModerationCliArgs(args);
  const { db, pool } = createDatabase(requireDatabaseUrl(env));
  try {
    const service = createSocialModerationService(db);
    if (command.command === 'list') {
      return {
        reports: await service.listReports(command.status, command.limit),
      };
    }
    return {
      report: await service.transitionReport({
        reportId: command.reportId,
        toStatus: command.toStatus,
        operatorId: command.operatorId,
        reasonCode: command.reasonCode,
      }),
    };
  } finally {
    await pool.end();
  }
};

const main = async (): Promise<void> => {
  try {
    const result = await runSocialModerationCli(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    const code =
      error instanceof SocialModerationServiceError
        ? error.code
        : 'SOCIAL_MODERATION_CLI_ERROR';
    const message = error instanceof Error ? error.message : 'Moderation command failed';
    process.stderr.write(`${JSON.stringify({ error: { code, message } })}\n`);
    process.exitCode = 1;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
