import { describe, expect, it } from 'vitest';

import {
  runSocialMediaCleanupOneShot,
  SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION,
} from './one-shot-runner.js';

describe('social media cleanup one-shot runner', () => {
  it('processes one claim at a time up to the bounded limit', async () => {
    const calls: number[] = [];
    const remaining = [1, 1, 0];
    const result = await runSocialMediaCleanupOneShot(
      {
        async cleanupTerminalBatch(limit) {
          calls.push(limit);
          return remaining.shift() ?? 0;
        },
      },
      { limit: 10 },
    );

    expect(calls).toEqual([1, 1, 1]);
    expect(result).toEqual({
      schemaVersion: SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION,
      worker: 'retention_cleanup',
      outcome: 'completed',
      requestedLimit: 10,
      processedCount: 2,
    });
  });

  it('stops between claims when graceful shutdown is requested', async () => {
    const controller = new AbortController();
    let calls = 0;
    const result = await runSocialMediaCleanupOneShot(
      {
        async cleanupTerminalBatch() {
          calls += 1;
          controller.abort();
          return 1;
        },
      },
      { limit: 10, signal: controller.signal },
    );

    expect(calls).toBe(1);
    expect(result).toMatchObject({
      outcome: 'interrupted',
      processedCount: 1,
    });
  });

  it('does not start a claim when already interrupted', async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;

    const result = await runSocialMediaCleanupOneShot(
      {
        async cleanupTerminalBatch() {
          called = true;
          return 0;
        },
      },
      { limit: 1, signal: controller.signal },
    );

    expect(called).toBe(false);
    expect(result.outcome).toBe('interrupted');
  });

  it('rejects invalid limits and invalid service counts', async () => {
    await expect(
      runSocialMediaCleanupOneShot(
        {
          async cleanupTerminalBatch() {
            return 0;
          },
        },
        { limit: 0 },
      ),
    ).rejects.toThrow('limit');
    await expect(
      runSocialMediaCleanupOneShot(
        {
          async cleanupTerminalBatch() {
            return 2;
          },
        },
        { limit: 1 },
      ),
    ).rejects.toThrow('batch count');
  });
});
