import { pathToFileURL } from 'node:url';

import {
  runStagingManagedMediaCommand,
  STAGING_MANAGED_MEDIA_COMMAND_SCHEMA_VERSION,
  StagingManagedMediaCommandError,
  type StagingManagedMediaCommandDependencies,
} from '../operations/staging-managed-media-command.js';

export const STAGING_MANAGED_MEDIA_CLI_EXIT_CODES = {
  success: 0,
  scenarioFailed: 1,
  invalidArguments: 64,
  failed: 70,
} as const;

type WritableJsonStream = {
  write(value: string): unknown;
};

export type StagingManagedMediaCliStreams = {
  stdout: WritableJsonStream;
  stderr: WritableJsonStream;
};

const writeJson = (stream: WritableJsonStream, value: unknown): void => {
  stream.write(`${JSON.stringify(value)}\n`);
};

export const runProviderStagingManagedMediaCli = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: StagingManagedMediaCommandDependencies = {},
  streams: StagingManagedMediaCliStreams = {
    stdout: process.stdout,
    stderr: process.stderr,
  },
): Promise<number> => {
  try {
    const evidence = await runStagingManagedMediaCommand(
      args,
      env,
      dependencies,
    );
    writeJson(streams.stdout, {
      commandSchemaVersion: STAGING_MANAGED_MEDIA_COMMAND_SCHEMA_VERSION,
      scenario: evidence.scenario,
      targetEnvironment: evidence.targetEnvironment,
      outcome: evidence.outcome,
      ...(evidence.failureStage
        ? { failureStage: evidence.failureStage }
        : {}),
      runtimePrepared: evidence.runtime.prepared,
      authOutcome: evidence.auth.outcome,
      mediaOutcome: evidence.media.outcome,
    });
    return evidence.outcome === 'passed'
      ? STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.success
      : STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.scenarioFailed;
  } catch (error) {
    const kind =
      error instanceof StagingManagedMediaCommandError
        ? error.kind
        : 'execution_failed';
    writeJson(streams.stderr, {
      commandSchemaVersion: STAGING_MANAGED_MEDIA_COMMAND_SCHEMA_VERSION,
      scenario: 'managed_media_staging_composition',
      outcome: 'failed',
      code: kind,
    });
    return kind === 'invalid_arguments'
      ? STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.invalidArguments
      : STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.failed;
  }
};

const main = async (): Promise<void> => {
  process.exitCode = await runProviderStagingManagedMediaCli(
    process.argv.slice(2),
  );
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
