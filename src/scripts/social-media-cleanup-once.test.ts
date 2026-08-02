import { describe, expect, it } from 'vitest';

import {
  executeSocialMediaCleanupCli,
  parseSocialMediaCleanupCliArgs,
  SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES,
  type SocialMediaCleanupCliRuntime,
} from './social-media-cleanup-once.js';

const testEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

describe('social media cleanup one-shot CLI', () => {
  it('parses only a bounded limit option', () => {
    expect(parseSocialMediaCleanupCliArgs([])).toEqual({ limit: 25 });
    expect(parseSocialMediaCleanupCliArgs(['--limit', '4'])).toEqual({
      limit: 4,
    });
    expect(() => parseSocialMediaCleanupCliArgs(['--unknown', '1'])).toThrow(
      'Unknown',
    );
    expect(() =>
      parseSocialMediaCleanupCliArgs(['--limit', '1', '--limit', '2']),
    ).toThrow('Duplicate');
  });

  it('returns privacy-safe aggregate completion and closes the runtime', async () => {
    let remaining = 2;
    let closed = 0;
    const runtime: SocialMediaCleanupCliRuntime = {
      service: {
        async cleanupTerminalBatch() {
          if (remaining === 0) return 0;
          remaining -= 1;
          return 1;
        },
      },
      async close() {
        closed += 1;
      },
    };

    const execution = await executeSocialMediaCleanupCli(
      ['--limit', '5'],
      testEnv(),
      undefined,
      { createRuntime: () => runtime },
    );

    expect(execution).toEqual({
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.completed,
      result: {
        schemaVersion: 1,
        worker: 'retention_cleanup',
        outcome: 'completed',
        requestedLimit: 5,
        processedCount: 2,
      },
    });
    expect(closed).toBe(1);
    expect(JSON.stringify(execution)).not.toMatch(
      /asset|email|objectKey|token|provider|userId/u,
    );
  });

  it('uses deterministic interrupted and invalid-argument exit codes', async () => {
    const controller = new AbortController();
    controller.abort();
    let runtimeCreated = false;

    const interrupted = await executeSocialMediaCleanupCli(
      ['--limit', '1'],
      testEnv(),
      controller.signal,
      {
        createRuntime: () => {
          runtimeCreated = true;
          return {
            service: {
              async cleanupTerminalBatch() {
                return 0;
              },
            },
            async close() {},
          };
        },
      },
    );
    expect(runtimeCreated).toBe(true);
    expect(interrupted.exitCode).toBe(
      SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.interrupted,
    );

    const invalid = await executeSocialMediaCleanupCli(
      ['--limit', '0'],
      testEnv(),
      undefined,
      {
        createRuntime: () => {
          throw new Error('must not run');
        },
      },
    );
    expect(invalid).toEqual({
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.invalidArguments,
      error: { code: 'INVALID_ARGUMENTS' },
    });
  });

  it('maps service and close failures to one bounded worker error', async () => {
    const execution = await executeSocialMediaCleanupCli(
      [],
      testEnv(),
      undefined,
      {
        createRuntime: () => ({
          service: {
            async cleanupTerminalBatch() {
              throw new Error('private object key and provider details');
            },
          },
          async close() {
            throw new Error('database connection details');
          },
        }),
      },
    );

    expect(execution).toEqual({
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.failed,
      error: { code: 'WORKER_FAILED' },
    });
  });
});
