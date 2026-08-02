import { describe, expect, it } from 'vitest';

import {
  executeSocialMediaCleanupCli,
  SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES,
} from './social-media-cleanup-once.js';

describe('social media cleanup one-shot configuration boundary', () => {
  it('maps invalid environment configuration to a bounded worker failure', async () => {
    let runtimeCreated = false;
    const execution = await executeSocialMediaCleanupCli(
      [],
      { NODE_ENV: 'production' },
      undefined,
      {
        createRuntime: () => {
          runtimeCreated = true;
          throw new Error('must not create runtime');
        },
      },
    );

    expect(runtimeCreated).toBe(false);
    expect(execution).toEqual({
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.failed,
      error: { code: 'WORKER_FAILED' },
    });
  });
});
