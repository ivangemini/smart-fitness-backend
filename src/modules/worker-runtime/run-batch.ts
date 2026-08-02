export const WORKER_RUNTIME_MAX_CLAIMS_PER_BATCH = 100 as const;

export type WorkerRuntimeSingleClaimTask = (
  signal: AbortSignal,
) => Promise<number>;

export type RunWorkerClaimBatchInput = {
  limit: number;
  signal: AbortSignal;
};

const assertLimit = (limit: number): void => {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > WORKER_RUNTIME_MAX_CLAIMS_PER_BATCH
  ) {
    throw new Error('Worker claim batch limit is outside bounded limits');
  }
};

export const runWorkerClaimBatch = async (
  processOne: WorkerRuntimeSingleClaimTask,
  input: RunWorkerClaimBatchInput,
): Promise<number> => {
  assertLimit(input.limit);
  let processed = 0;
  while (processed < input.limit && !input.signal.aborted) {
    const count = await processOne(input.signal);
    if (count !== 0 && count !== 1) {
      throw new Error('Worker single-claim task returned an invalid count');
    }
    if (count === 0) break;
    processed += 1;
  }
  return processed;
};
