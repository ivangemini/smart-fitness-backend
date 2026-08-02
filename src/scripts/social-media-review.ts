import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createDatabase } from '../db/client.js';
import {
  SOCIAL_MEDIA_REVIEW_ACTIONS,
  SOCIAL_MEDIA_REVIEW_REASON_CODES,
} from '../schema/social-media-review-actions.js';
import {
  createSocialMediaReviewEvidenceService,
  createSocialMediaReviewService,
  type SocialMediaReviewEvidenceReader,
  SocialMediaReviewEvidenceServiceError,
  SocialMediaReviewServiceError,
} from '../services/social-media-review/index.js';

const operatorIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$/);
const outputPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .refine((value) => !value.includes('\0'));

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

const exportCommandSchema = z
  .object({
    command: z.literal('export'),
    assetId: z.string().uuid(),
    expectedStateVersion: z.coerce.number().int().positive(),
    operatorId: operatorIdSchema,
    output: outputPathSchema,
  })
  .strict();

export type SocialMediaReviewCliCommand =
  | z.infer<typeof listCommandSchema>
  | z.infer<typeof decideCommandSchema>
  | z.infer<typeof exportCommandSchema>;

export type SocialMediaReviewEvidenceFileWriter = (
  path: string,
  body: Buffer,
) => Promise<void>;

export type SocialMediaReviewCliDependencies = {
  evidenceReader?: SocialMediaReviewEvidenceReader;
  writeEvidenceFile?: SocialMediaReviewEvidenceFileWriter;
};

export class SocialMediaReviewCliError extends Error {
  constructor(
    readonly code:
      | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_OUTPUT_EXISTS'
      | 'SOCIAL_MEDIA_REVIEW_EVIDENCE_OUTPUT_FAILED',
  ) {
    super(code);
    this.name = 'SocialMediaReviewCliError';
  }
}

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
  if (command === 'export') {
    rejectUnknownFlags(flags, [
      'asset-id',
      'expected-state-version',
      'operator-id',
      'output',
    ]);
    return exportCommandSchema.parse({
      command,
      assetId: flags.get('asset-id'),
      expectedStateVersion: flags.get('expected-state-version'),
      operatorId: flags.get('operator-id'),
      output: flags.get('output'),
    });
  }
  throw new Error(
    'Expected `list`, `decide`, or `export` media review command',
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

export const writeSocialMediaReviewEvidenceFile: SocialMediaReviewEvidenceFileWriter =
  async (path, body) => {
    try {
      await writeFile(path, body, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      ) {
        throw new SocialMediaReviewCliError(
          'SOCIAL_MEDIA_REVIEW_EVIDENCE_OUTPUT_EXISTS',
        );
      }
      throw new SocialMediaReviewCliError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_OUTPUT_FAILED',
      );
    }
  };

export const runSocialMediaReviewCli = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: SocialMediaReviewCliDependencies = {},
): Promise<unknown> => {
  const command = parseSocialMediaReviewCliArgs(args);
  const { db, pool } = createDatabase(requireDatabaseUrl(env));
  try {
    const service = createSocialMediaReviewService(db);
    if (command.command === 'list') {
      return { assets: await service.list(command.limit) };
    }
    if (command.command === 'decide') {
      return { asset: await service.decide(command) };
    }
    if (!dependencies.evidenceReader) {
      throw new SocialMediaReviewEvidenceServiceError(
        'SOCIAL_MEDIA_REVIEW_EVIDENCE_UNAVAILABLE',
      );
    }
    const evidence = await createSocialMediaReviewEvidenceService(
      db,
      dependencies.evidenceReader,
    ).export(command);
    await (
      dependencies.writeEvidenceFile ?? writeSocialMediaReviewEvidenceFile
    )(command.output, evidence.body);
    return {
      evidence: {
        schemaVersion: evidence.schemaVersion,
        assetId: evidence.assetId,
        stateVersion: evidence.stateVersion,
        contentType: evidence.contentType,
        contentLength: evidence.contentLength,
        sha256: evidence.sha256,
        exportedAt: evidence.exportedAt,
        output: command.output,
      },
    };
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
      error instanceof SocialMediaReviewServiceError ||
      error instanceof SocialMediaReviewEvidenceServiceError ||
      error instanceof SocialMediaReviewCliError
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
