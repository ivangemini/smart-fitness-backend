import { z } from 'zod';

import {
  runStagingAuthSmokeScenario,
  type StagingAuthSmokeRequest,
  type StagingAuthSmokeSecrets,
  type StagingAuthSmokeTransport,
} from './staging-auth-smoke-scenario.js';
import type { StagingSmokePlan } from './staging-smoke-runner.js';

const refreshedOwnerResponseSchema = z
  .object({
    user: z
      .object({
        id: z.string().uuid(),
      })
      .passthrough(),
  })
  .passthrough();

export type StagingSyntheticAuthLease = Readonly<{
  syntheticOwnerId: string;
}>;

export type StagingSyntheticAuthSummary = {
  outcome: 'passed' | 'failed';
  accountDeleted: boolean;
  sessionRevocationVerified: boolean;
};

export type StagingSyntheticAuthCallbackSummary = {
  started: boolean;
  outcome: 'passed' | 'failed' | 'not_run';
};

export type StagingSyntheticAuthLeaseResult<T> = {
  auth: StagingSyntheticAuthSummary;
  callback: StagingSyntheticAuthCallbackSummary;
  result?: T;
};

export type StagingSyntheticAuthLeaseProvider = {
  withSyntheticSession<T>(
    input: {
      plan: StagingSmokePlan;
      confirmation: string;
    },
    useSession: (lease: StagingSyntheticAuthLease) => Promise<T>,
  ): Promise<StagingSyntheticAuthLeaseResult<T>>;
};

export type StagingSyntheticAuthLeaseProviderOptions = {
  secrets: StagingAuthSmokeSecrets;
  transport: StagingAuthSmokeTransport;
  now?: () => Date;
  monotonicNow?: () => number;
};

const requestPath = (request: StagingAuthSmokeRequest): string =>
  new URL(request.url).pathname;

const isRefreshRequest = (request: StagingAuthSmokeRequest): boolean =>
  request.method === 'POST' && requestPath(request) === '/v1/auth/refresh';

const isDeleteAccountRequest = (request: StagingAuthSmokeRequest): boolean =>
  request.method === 'DELETE' && requestPath(request) === '/v1/auth/account';

export const createStagingSyntheticAuthLeaseProvider = ({
  secrets,
  transport,
  now,
  monotonicNow,
}: StagingSyntheticAuthLeaseProviderOptions): StagingSyntheticAuthLeaseProvider => ({
  async withSyntheticSession<T>(
    input: {
      plan: StagingSmokePlan;
      confirmation: string;
    },
    useSession: (lease: StagingSyntheticAuthLease) => Promise<T>,
  ): Promise<StagingSyntheticAuthLeaseResult<T>> {
    const { plan, confirmation } = input;
    let refreshedOwnerId: string | undefined;
    let callbackStarted = false;
    let callbackSucceeded = false;
    let callbackResult: T | undefined;

    const leaseTransport: StagingAuthSmokeTransport = async (request) => {
      if (
        isDeleteAccountRequest(request) &&
        !callbackStarted &&
        refreshedOwnerId !== undefined
      ) {
        callbackStarted = true;
        try {
          callbackResult = await useSession(
            Object.freeze({ syntheticOwnerId: refreshedOwnerId }),
          );
          callbackSucceeded = true;
        } catch {
          callbackSucceeded = false;
        }
      }

      const response = await transport(request);
      if (isRefreshRequest(request) && response.status === 200) {
        const parsed = refreshedOwnerResponseSchema.safeParse(response.body);
        refreshedOwnerId = parsed.success ? parsed.data.user.id : undefined;
      }
      return response;
    };

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation,
      secrets,
      transport: leaseTransport,
      ...(now === undefined ? {} : { now }),
      ...(monotonicNow === undefined ? {} : { monotonicNow }),
    });

    const authPassed =
      evidence.outcome === 'passed' &&
      evidence.accountDeleted &&
      evidence.sessionRevocationVerified;

    return {
      auth: {
        outcome: authPassed ? 'passed' : 'failed',
        accountDeleted: evidence.accountDeleted,
        sessionRevocationVerified: evidence.sessionRevocationVerified,
      },
      callback: {
        started: callbackStarted,
        outcome: callbackStarted
          ? callbackSucceeded
            ? 'passed'
            : 'failed'
          : 'not_run',
      },
      ...(callbackSucceeded ? { result: callbackResult as T } : {}),
    };
  },
});
