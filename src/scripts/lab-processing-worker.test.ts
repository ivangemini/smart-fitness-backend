import { describe, expect, it, vi } from 'vitest';

import {
  runLabProcessingProcess,
  type LabProcessingProcessResources,
} from './lab-processing-worker.js';

const resources = (
  result:
    { processed: false } | { processed: true; status: 'succeeded' | 'failed' },
): LabProcessingProcessResources => ({
  runOnce: vi.fn().mockResolvedValue(result),
  close: vi.fn().mockResolvedValue(undefined),
});

describe('runLabProcessingProcess', () => {
  it('returns an aggregate-only successful summary', async () => {
    const result = await runLabProcessingProcess(
      {},
      {
        createResources: async () =>
          resources({ processed: true, status: 'succeeded' }),
      },
    );
    expect(result).toEqual({
      workerSchemaVersion: 1,
      worker: 'labs_processing',
      processed: true,
      status: 'succeeded',
    });
    expect(JSON.stringify(result)).not.toContain('jobId');
    expect(JSON.stringify(result)).not.toContain('documentId');
    expect(JSON.stringify(result)).not.toContain('userId');
  });

  it('returns an idle summary without leaking identifiers', async () => {
    await expect(
      runLabProcessingProcess(
        {},
        {
          createResources: async () => resources({ processed: false }),
        },
      ),
    ).resolves.toEqual({
      workerSchemaVersion: 1,
      worker: 'labs_processing',
      processed: false,
    });
  });

  it('always closes resources after worker failure', async () => {
    const runtime = resources({ processed: false });
    vi.mocked(runtime.runOnce).mockRejectedValueOnce(
      new Error('worker failed'),
    );
    await expect(
      runLabProcessingProcess({}, { createResources: async () => runtime }),
    ).rejects.toThrow('worker failed');
    expect(runtime.close).toHaveBeenCalledOnce();
  });
});
