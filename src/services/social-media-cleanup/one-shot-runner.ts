export const SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MEDIA_CLEANUP_RUN_MAX_LIMIT = 100 as const;

export type SocialMediaCleanupBatch = {
  cleanupTerminalBatch(limit: number): Promise<number>;
};

export type SocialMediaCleanupRunOutcome = 'completed' | 'interrupted';

export type SocialMediaCleanupRunResult = {
  schemaVersion: typeof SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION;
  worker: 'retention_cleanup';
  outcome: SocialMediaCleanupRunOutcome;
  requestedLimit: number;
  processedCount: number;
};

export type SocialMediaCleanupRunOptions = {
  limit: number;
  signal?: AbortSignal;
};

const validateLimit = (limit: number): void => {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > SOCIAL_MEDIA_CLEANUP_RUN_MAX_LIMIT
  ) {
    throw new Error('Media cleanup one-shot limit is invalid');
  }
};

export const runSocialMediaCleanupOneShot = async (
  service: SocialMediaCleanupBatch,
  options: SocialMediaCleanupRunOptions,
): Promise<SocialMediaCleanupRunResult> => {
  validateLimit(options.limit);
  let processedCount = 0;

  for (let index = 0; index < options.limit; index += 1) {
    if (options.signal?.aborted) {
      return {
        schemaVersion: SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION,
        worker: 'retention_cleanup',
        outcome: 'interrupted',
        requestedLimit: options.limit,
        processedCount,
      };
    }
    const processed = await service.cleanupTerminalBatch(1);
    if (processed === 0) break;
    if (processed !== 1) {
      throw new Error('Media cleanup one-shot returned an invalid batch count');
    }
    processedCount += 1;
  }

  return {
    schemaVersion: SOCIAL_MEDIA_CLEANUP_RUN_SCHEMA_VERSION,
    worker: 'retention_cleanup',
    outcome: options.signal?.aborted ? 'interrupted' : 'completed',
    requestedLimit: options.limit,
    processedCount,
  };
};
