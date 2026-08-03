import { z } from 'zod';

import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const MAX_AUTH_RESPONSE_BYTES = 128 * 1024;

const authSecretsSchema = z
  .object({
    email: z.string().trim().email().max(320),
    password: z.string().min(12).max(200),
    deviceName: z.string().trim().min(1).max(160),
    platform: z.string().trim().min(1).max(32),
    appVersion: z.string().trim().min(1).max(64),
  })
  .strict();

const isoTimestampSchema = z.string().datetime({ offset: true });
const nullableTimestampSchema = isoTimestampSchema.nullable();

const authResponseSchema = z
  .object({
    user: z
      .object({
        id: z.string().uuid(),
        email: z.string().email(),
        displayName: z.string().nullable(),
        avatarUrl: z.string().url().nullable(),
        createdAt: isoTimestampSchema,
        updatedAt: isoTimestampSchema,
      })
      .strict(),
    device: z
      .object({
        id: z.string().uuid(),
        userId: z.string().uuid(),
        deviceName: z.string(),
        platform: z.string(),
        appVersion: z.string(),
        lastSeenAt: isoTimestampSchema,
      })
      .strict(),
    session: z
      .object({
        id: z.string().uuid(),
        userId: z.string().uuid(),
        deviceId: z.string().uuid(),
        expiresAt: isoTimestampSchema,
        revokedAt: nullableTimestampSchema,
      })
      .strict(),
    accessToken: z.string().min(32).max(8192),
    refreshToken: z.string().min(32).max(8192),
    tokenType: z.literal('Bearer'),
  })
  .strict();

type AuthResponse = z.infer<typeof authResponseSchema>;

const meResponseSchema = authResponseSchema
  .pick({ user: true, device: true, session: true })
  .strict();

const successResponseSchema = z.object({ success: z.literal(true) }).strict();

export type StagingAuthSmokeSecrets = z.infer<typeof authSecretsSchema>;

export type StagingAuthSmokeRequest = {
  method: 'GET' | 'POST' | 'DELETE';
  url: string;
  timeoutMs: number;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  captureJson: boolean;
};

export type StagingAuthSmokeResponse = {
  status: number;
  body?: unknown;
};

export type StagingAuthSmokeTransport = (
  request: StagingAuthSmokeRequest,
) => Promise<StagingAuthSmokeResponse>;

export type StagingAuthSmokeEvidenceStep = {
  id:
    | 'register'
    | 'login_existing'
    | 'me_registered'
    | 'refresh'
    | 'me_refreshed'
    | 'delete_account'
    | 'verify_session_revoked';
  method: StagingAuthSmokeRequest['method'];
  path: string;
  status: number | null;
  outcome: 'passed' | 'failed';
  failureCategory?:
    | 'transport'
    | 'unexpected_status'
    | 'invalid_response'
    | 'identity_mismatch';
  durationMs: number;
};

export type StagingAuthSmokeEvidence = {
  schemaVersion: 'smart-fitness.staging-auth-smoke-evidence.v1';
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'synthetic_auth_session';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  accountDeleted: boolean;
  sessionRevocationVerified: boolean;
  steps: StagingAuthSmokeEvidenceStep[];
};

type StepSpec = Pick<StagingAuthSmokeEvidenceStep, 'id' | 'method' | 'path'> & {
  expectedStatuses: readonly number[];
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  captureJson?: boolean;
};

type StepResult = {
  passed: boolean;
  status: number | null;
  body?: unknown;
};

const readBoundedJson = async (response: Response): Promise<unknown> => {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (
      !Number.isInteger(parsedLength) ||
      parsedLength < 0 ||
      parsedLength > MAX_AUTH_RESPONSE_BYTES
    ) {
      throw new Error('staging auth response is invalid');
    }
  }
  if (!response.body) throw new Error('staging auth response is invalid');

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_AUTH_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('staging auth response is invalid');
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes),
  ) as unknown;
};

const defaultTransport: StagingAuthSmokeTransport = async (request) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), request.timeoutMs);
  try {
    const headers = { ...(request.headers ?? {}) };
    const init: RequestInit = {
      method: request.method,
      redirect: 'error',
      signal: controller.signal,
    };
    if (request.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(request.body);
    }
    if (Object.keys(headers).length > 0) init.headers = headers;

    const response = await fetch(request.url, init);
    if (
      request.captureJson &&
      response.status >= 200 &&
      response.status < 500
    ) {
      return { status: response.status, body: await readBoundedJson(response) };
    }
    return { status: response.status };
  } finally {
    clearTimeout(timeout);
  }
};

const parseSecrets = (
  input: unknown,
  fixtureNamespace: string,
): StagingAuthSmokeSecrets => {
  const parsed = authSecretsSchema.safeParse(input);
  if (!parsed.success) throw new Error('staging auth secrets are invalid');

  const emailLocalPart = parsed.data.email.split('@')[0]?.toLowerCase() ?? '';
  if (
    !emailLocalPart.includes(fixtureNamespace.toLowerCase()) ||
    !parsed.data.deviceName
      .toLowerCase()
      .includes(fixtureNamespace.toLowerCase())
  ) {
    throw new Error('staging auth secrets are not synthetic-fixture scoped');
  }
  return parsed.data;
};

const bearerHeaders = (accessToken: string): Record<string, string> => ({
  authorization: `Bearer ${accessToken}`,
});

const identitiesMatch = (
  auth: AuthResponse,
  expectedEmail: string,
  expectedUserId?: string,
  expectedDeviceId?: string,
): boolean =>
  auth.user.email.toLowerCase() === expectedEmail.toLowerCase() &&
  auth.user.id === auth.device.userId &&
  auth.user.id === auth.session.userId &&
  auth.device.id === auth.session.deviceId &&
  (expectedUserId === undefined || auth.user.id === expectedUserId) &&
  (expectedDeviceId === undefined || auth.device.id === expectedDeviceId) &&
  auth.session.revokedAt === null;

export const runStagingAuthSmokeScenario = async ({
  plan: planInput,
  confirmation,
  secrets: secretsInput,
  transport = defaultTransport,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
}: {
  plan: unknown;
  confirmation: string;
  secrets: unknown;
  transport?: StagingAuthSmokeTransport;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingAuthSmokeEvidence> => {
  const plan: StagingSmokePlan = parseStagingSmokePlan(planInput);
  if (confirmation !== stagingSmokeConfirmation(plan)) {
    throw new Error('staging auth confirmation is invalid');
  }
  const secrets = parseSecrets(secretsInput, plan.syntheticFixtureNamespace);
  const baseUrl = new URL(plan.apiBaseUrl);
  const startedAt = now().toISOString();
  const steps: StagingAuthSmokeEvidenceStep[] = [];
  let accountDeleted = false;
  let sessionRevocationVerified = false;

  const execute = async (spec: StepSpec): Promise<StepResult> => {
    const started = monotonicNow();
    try {
      const response = await transport({
        method: spec.method,
        url: new URL(spec.path, baseUrl).toString(),
        timeoutMs: plan.requestTimeoutMs,
        captureJson: spec.captureJson ?? false,
        ...(spec.headers ? { headers: spec.headers } : {}),
        ...(spec.body ? { body: spec.body } : {}),
      });
      const passed = spec.expectedStatuses.includes(response.status);
      steps.push({
        id: spec.id,
        method: spec.method,
        path: spec.path,
        status: response.status,
        outcome: passed ? 'passed' : 'failed',
        ...(passed ? {} : { failureCategory: 'unexpected_status' as const }),
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      return {
        passed,
        status: response.status,
        ...(response.body === undefined ? {} : { body: response.body }),
      };
    } catch {
      steps.push({
        id: spec.id,
        method: spec.method,
        path: spec.path,
        status: null,
        outcome: 'failed',
        failureCategory: 'transport',
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      return { passed: false, status: null };
    }
  };

  const markValidationFailure = (
    category: 'invalid_response' | 'identity_mismatch',
  ): void => {
    const step = steps.at(-1);
    if (!step) return;
    step.outcome = 'failed';
    step.failureCategory = category;
  };

  const authBody = {
    email: secrets.email,
    password: secrets.password,
    deviceName: secrets.deviceName,
    platform: secrets.platform,
    appVersion: secrets.appVersion,
  };

  const register = await execute({
    id: 'register',
    method: 'POST',
    path: '/v1/auth/register',
    expectedStatuses: [200, 409],
    body: authBody,
    captureJson: true,
  });

  let auth: AuthResponse | null = null;
  if (register.passed && register.status === 200) {
    const parsed = authResponseSchema.safeParse(register.body);
    if (!parsed.success) markValidationFailure('invalid_response');
    else if (!identitiesMatch(parsed.data, secrets.email)) {
      markValidationFailure('identity_mismatch');
    } else auth = parsed.data;
  } else if (register.passed && register.status === 409) {
    const login = await execute({
      id: 'login_existing',
      method: 'POST',
      path: '/v1/auth/login',
      expectedStatuses: [200],
      body: authBody,
      captureJson: true,
    });
    if (login.passed) {
      const parsed = authResponseSchema.safeParse(login.body);
      if (!parsed.success) markValidationFailure('invalid_response');
      else if (!identitiesMatch(parsed.data, secrets.email)) {
        markValidationFailure('identity_mismatch');
      } else auth = parsed.data;
    }
  }

  if (auth) {
    const me = await execute({
      id: 'me_registered',
      method: 'GET',
      path: '/v1/auth/me',
      expectedStatuses: [200],
      headers: bearerHeaders(auth.accessToken),
      captureJson: true,
    });
    if (me.passed) {
      const parsed = meResponseSchema.safeParse(me.body);
      if (!parsed.success) markValidationFailure('invalid_response');
      else if (
        parsed.data.user.id !== auth.user.id ||
        parsed.data.device.id !== auth.device.id ||
        parsed.data.user.email.toLowerCase() !== secrets.email.toLowerCase()
      ) {
        markValidationFailure('identity_mismatch');
      }
    }

    if (steps.at(-1)?.outcome === 'passed') {
      const refresh = await execute({
        id: 'refresh',
        method: 'POST',
        path: '/v1/auth/refresh',
        expectedStatuses: [200],
        body: { refreshToken: auth.refreshToken },
        captureJson: true,
      });
      if (refresh.passed) {
        const parsed = authResponseSchema.safeParse(refresh.body);
        if (!parsed.success) markValidationFailure('invalid_response');
        else if (
          !identitiesMatch(
            parsed.data,
            secrets.email,
            auth.user.id,
            auth.device.id,
          )
        ) {
          markValidationFailure('identity_mismatch');
        } else auth = parsed.data;
      }
    }

    if (steps.at(-1)?.outcome === 'passed') {
      const me = await execute({
        id: 'me_refreshed',
        method: 'GET',
        path: '/v1/auth/me',
        expectedStatuses: [200],
        headers: bearerHeaders(auth.accessToken),
        captureJson: true,
      });
      if (me.passed) {
        const parsed = meResponseSchema.safeParse(me.body);
        if (!parsed.success) markValidationFailure('invalid_response');
        else if (
          parsed.data.user.id !== auth.user.id ||
          parsed.data.device.id !== auth.device.id ||
          parsed.data.user.email.toLowerCase() !== secrets.email.toLowerCase()
        ) {
          markValidationFailure('identity_mismatch');
        }
      }
    }

    if (steps.at(-1)?.outcome === 'passed') {
      const deleted = await execute({
        id: 'delete_account',
        method: 'DELETE',
        path: '/v1/auth/account',
        expectedStatuses: [200],
        headers: bearerHeaders(auth.accessToken),
        body: { password: secrets.password },
        captureJson: true,
      });
      if (deleted.passed) {
        const parsed = successResponseSchema.safeParse(deleted.body);
        if (!parsed.success) markValidationFailure('invalid_response');
        else accountDeleted = true;
      }
    }

    if (accountDeleted) {
      const revoked = await execute({
        id: 'verify_session_revoked',
        method: 'GET',
        path: '/v1/auth/me',
        expectedStatuses: [401],
        headers: bearerHeaders(auth.accessToken),
      });
      sessionRevocationVerified = revoked.passed;
    }
  }

  const outcome =
    accountDeleted &&
    sessionRevocationVerified &&
    steps.every((step) => step.outcome === 'passed')
      ? 'passed'
      : 'failed';

  return {
    schemaVersion: 'smart-fitness.staging-auth-smoke-evidence.v1',
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: baseUrl.hostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'synthetic_auth_session',
    startedAt,
    completedAt: now().toISOString(),
    outcome,
    accountDeleted,
    sessionRevocationVerified,
    steps,
  };
};
