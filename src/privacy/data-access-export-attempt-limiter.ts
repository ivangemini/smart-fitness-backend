import type { RepositoryDb } from '../db/repository.js';
import { DataAccessExportAttemptLimitRepository } from '../repositories/data-access-export-attempt-limit-repository.js';

export type DataAccessExportAttemptDecision = 'allowed' | 'rate_limited';

export type DataAccessExportAttemptGuard = (input: {
  userId: string;
  sessionId: string;
}) => Promise<DataAccessExportAttemptDecision>;

export type DataAccessExportAttemptPolicy = {
  policyKey: string;
  windowSeconds: number;
  maxAttempts: number;
};

export const DATA_ACCESS_EXPORT_ATTEMPT_POLICY = {
  policyKey: 'data_access_export_prepare_15m',
  windowSeconds: 15 * 60,
  maxAttempts: 5,
} as const satisfies DataAccessExportAttemptPolicy;

type DataAccessExportAttemptLimiterOptions = {
  policy?: DataAccessExportAttemptPolicy;
  now?: () => Date;
};

const getWindowStartedAt = (now: Date, windowSeconds: number): Date => {
  const windowMilliseconds = windowSeconds * 1000;
  return new Date(
    Math.floor(now.getTime() / windowMilliseconds) * windowMilliseconds,
  );
};

const assertPolicy = (policy: DataAccessExportAttemptPolicy): void => {
  if (!policy.policyKey.trim() || policy.policyKey.length > 64) {
    throw new Error('Invalid data export attempt policy key');
  }
  if (
    !Number.isInteger(policy.windowSeconds) ||
    policy.windowSeconds < 1 ||
    policy.windowSeconds > 86400
  ) {
    throw new Error('Invalid data export attempt policy window');
  }
  if (!Number.isInteger(policy.maxAttempts) || policy.maxAttempts < 1) {
    throw new Error('Invalid data export attempt policy maximum');
  }
};

export const createPostgresDataAccessExportAttemptGuard = (
  db: RepositoryDb,
  options: DataAccessExportAttemptLimiterOptions = {},
): DataAccessExportAttemptGuard => {
  const policy = options.policy ?? DATA_ACCESS_EXPORT_ATTEMPT_POLICY;
  const now = options.now ?? (() => new Date());
  assertPolicy(policy);

  const repository = new DataAccessExportAttemptLimitRepository(db);

  return async (input) => {
    // The durable key is intentionally account-scoped. A new session cannot
    // bypass the same authenticated account's export-attempt budget.
    void input.sessionId;
    const currentTime = now();
    const usage = await repository.consume({
      userId: input.userId,
      policyKey: policy.policyKey,
      windowSeconds: policy.windowSeconds,
      windowStartedAt: getWindowStartedAt(currentTime, policy.windowSeconds),
      maxAttempts: policy.maxAttempts,
    });

    return usage.requestCount <= policy.maxAttempts
      ? 'allowed'
      : 'rate_limited';
  };
};
