import { open, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { z } from 'zod';

import { SOCIAL_MEDIA_UPLOAD_LIMITS } from '../modules/social-media/upload-contracts.js';
import { createStagingAuthFetchTransport } from './staging-auth-fetch-transport.js';
import {
  createStagingSyntheticAuthLeaseProvider,
  type StagingSyntheticAuthLeaseProvider,
} from './staging-auth-session-lease.js';
import type { StagingAuthSmokeSecrets } from './staging-auth-smoke-scenario.js';
import {
  runStagingManagedMediaComposition,
  type StagingManagedMediaCompositionEvidence,
} from './staging-managed-media-composition.js';
import {
  createStagingManagedMediaRuntimeResources,
  type StagingManagedMediaRuntimeResources,
} from './staging-managed-media-runtime-binding.js';
import { stagingManagedMediaFixtureSchema } from './staging-managed-media-smoke-contracts.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const MAX_PLAN_BYTES = 64 * 1024;
const MAX_AUTH_SECRETS_BYTES = 16 * 1024;
const MAX_FIXTURE_MANIFEST_BYTES = 16 * 1024;

export const STAGING_MANAGED_MEDIA_COMMAND_SCHEMA_VERSION = 1 as const;

export type StagingManagedMediaCommand = {
  planPath: string;
  authSecretsPath: string;
  fixtureManifestPath: string;
  fixtureBytesPath: string;
  evidencePath: string;
  confirmation: string;
};

export type StagingManagedMediaCommandErrorKind =
  'invalid_arguments' | 'execution_failed';

export class StagingManagedMediaCommandError extends Error {
  constructor(readonly kind: StagingManagedMediaCommandErrorKind) {
    super('Staging managed-media command failed');
    this.name = 'StagingManagedMediaCommandError';
  }
}

export type StagingManagedMediaCommandFilePort = {
  readText(path: string, maxBytes: number): Promise<string>;
  readBytes(path: string, maxBytes: number): Promise<Uint8Array>;
  writeCreateOnly(path: string, content: string): Promise<void>;
};

export type StagingManagedMediaCommandDependencies = {
  files?: StagingManagedMediaCommandFilePort;
  createRuntimeResources?: (
    plan: StagingSmokePlan,
    env: NodeJS.ProcessEnv,
  ) => Promise<StagingManagedMediaRuntimeResources>;
  createAuthLeaseProvider?: (
    secrets: unknown,
  ) => StagingSyntheticAuthLeaseProvider;
  runComposition?: typeof runStagingManagedMediaComposition;
};

const fixtureManifestSchema = z
  .object({
    schemaVersion: z.literal('smart-fitness.staging-managed-media-fixture.v1'),
    fixtureId: z.string().min(16).max(128),
    idempotencyKey: z.string().min(16).max(128),
    assetType: z.enum(['avatar', 'workout_post_image']),
    mediaType: z.enum(['image/jpeg', 'image/png']),
    allowedUploadHostname: z.string().min(1).max(253),
  })
  .strict();

const readBoundedFile = async (
  path: string,
  maxBytes: number,
): Promise<Buffer> => {
  const handle = await open(path, 'r');
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size < 1 || stats.size > maxBytes) {
      throw new Error('Bounded staging input is invalid');
    }

    const buffer = Buffer.alloc(stats.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        offset,
        buffer.length - offset,
        offset,
      );
      if (bytesRead < 1) throw new Error('Bounded staging input is invalid');
      offset += bytesRead;
    }

    const probe = Buffer.alloc(1);
    const { bytesRead: trailingBytes } = await handle.read(
      probe,
      0,
      1,
      buffer.length,
    );
    if (trailingBytes !== 0) {
      throw new Error('Bounded staging input changed while being read');
    }
    return buffer;
  } finally {
    await handle.close();
  }
};

export const stagingManagedMediaCommandFilePort: StagingManagedMediaCommandFilePort =
  {
    readText: async (path, maxBytes) =>
      new TextDecoder('utf-8', { fatal: true }).decode(
        await readBoundedFile(path, maxBytes),
      ),
    readBytes: async (path, maxBytes) =>
      new Uint8Array(await readBoundedFile(path, maxBytes)),
    writeCreateOnly: (path, content) =>
      writeFile(path, content, { encoding: 'utf8', flag: 'wx' }),
  };

const parseFlags = (args: string[]): Map<string, string> => {
  if (args.length % 2 !== 0) {
    throw new StagingManagedMediaCommandError('invalid_arguments');
  }
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) {
      throw new StagingManagedMediaCommandError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new StagingManagedMediaCommandError('invalid_arguments');
    }
    flags.set(normalized, value);
  }
  return flags;
};

export const parseStagingManagedMediaCommand = (
  args: string[],
): StagingManagedMediaCommand => {
  const flags = parseFlags(args);
  const allowed = new Set([
    'plan',
    'auth-secrets',
    'fixture-manifest',
    'fixture-bytes',
    'evidence',
    'confirm',
  ]);
  for (const key of flags.keys()) {
    if (!allowed.has(key)) {
      throw new StagingManagedMediaCommandError('invalid_arguments');
    }
  }

  const required = (name: string): string => {
    const value = flags.get(name);
    if (!value) {
      throw new StagingManagedMediaCommandError('invalid_arguments');
    }
    return value;
  };

  return {
    planPath: resolve(required('plan')),
    authSecretsPath: resolve(required('auth-secrets')),
    fixtureManifestPath: resolve(required('fixture-manifest')),
    fixtureBytesPath: resolve(required('fixture-bytes')),
    evidencePath: resolve(required('evidence')),
    confirmation: required('confirm'),
  };
};

const parseJson = (value: string): unknown => JSON.parse(value) as unknown;

const readConfirmedPlan = async (
  command: StagingManagedMediaCommand,
  files: StagingManagedMediaCommandFilePort,
): Promise<StagingSmokePlan> => {
  try {
    const plan = parseStagingSmokePlan(
      parseJson(await files.readText(command.planPath, MAX_PLAN_BYTES)),
    );
    if (command.confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
    return plan;
  } catch {
    throw new StagingManagedMediaCommandError('invalid_arguments');
  }
};

const readScenarioInputs = async (
  command: StagingManagedMediaCommand,
  plan: StagingSmokePlan,
  files: StagingManagedMediaCommandFilePort,
): Promise<{ secrets: unknown; fixture: unknown }> => {
  try {
    const secrets = parseJson(
      await files.readText(command.authSecretsPath, MAX_AUTH_SECRETS_BYTES),
    );
    const manifest = fixtureManifestSchema.parse(
      parseJson(
        await files.readText(
          command.fixtureManifestPath,
          MAX_FIXTURE_MANIFEST_BYTES,
        ),
      ),
    );
    if (
      !manifest.fixtureId.includes(plan.syntheticFixtureNamespace) ||
      !manifest.idempotencyKey.includes(plan.syntheticFixtureNamespace)
    ) {
      throw new Error('Synthetic namespace mismatch');
    }
    const bytes = await files.readBytes(
      command.fixtureBytesPath,
      SOCIAL_MEDIA_UPLOAD_LIMITS[manifest.assetType].maxBytes,
    );
    const fixture = stagingManagedMediaFixtureSchema.parse({
      fixtureId: manifest.fixtureId,
      idempotencyKey: manifest.idempotencyKey,
      assetType: manifest.assetType,
      mediaType: manifest.mediaType,
      allowedUploadHostname: manifest.allowedUploadHostname,
      bytes,
    });
    return { secrets, fixture };
  } catch {
    throw new StagingManagedMediaCommandError('invalid_arguments');
  }
};

export const runStagingManagedMediaCommand = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: StagingManagedMediaCommandDependencies = {},
): Promise<StagingManagedMediaCompositionEvidence> => {
  const command = parseStagingManagedMediaCommand(args);
  const files = dependencies.files ?? stagingManagedMediaCommandFilePort;
  const plan = await readConfirmedPlan(command, files);
  const { secrets, fixture } = await readScenarioInputs(command, plan, files);
  const createRuntimeResources =
    dependencies.createRuntimeResources ??
    createStagingManagedMediaRuntimeResources;
  const createAuthLeaseProvider =
    dependencies.createAuthLeaseProvider ??
    ((input: unknown) =>
      createStagingSyntheticAuthLeaseProvider({
        secrets: input as StagingAuthSmokeSecrets,
        transport: createStagingAuthFetchTransport(),
      }));
  const runComposition =
    dependencies.runComposition ?? runStagingManagedMediaComposition;

  let resources: StagingManagedMediaRuntimeResources | undefined;
  let evidence: StagingManagedMediaCompositionEvidence | undefined;
  let executionFailed = false;
  try {
    evidence = await runComposition({
      plan,
      confirmation: command.confirmation,
      fixture,
      dependencies: {
        prepareRuntime: async (runtimePlan) => {
          resources = await createRuntimeResources(runtimePlan, env);
          return resources.runtime;
        },
        authLeaseProvider: createAuthLeaseProvider(secrets),
      },
    });
  } catch {
    executionFailed = true;
  } finally {
    if (resources) {
      try {
        await resources.close();
      } catch {
        executionFailed = true;
      }
    }
  }

  if (executionFailed || !evidence) {
    throw new StagingManagedMediaCommandError('execution_failed');
  }

  try {
    await files.writeCreateOnly(
      command.evidencePath,
      `${JSON.stringify(evidence, null, 2)}\n`,
    );
  } catch {
    throw new StagingManagedMediaCommandError('execution_failed');
  }
  return evidence;
};
