import { isIP } from 'node:net';

import { z } from 'zod';

import { appCapabilitiesResponseSchema } from '../modules/capabilities/contracts.js';

const smokeMethodSchema = z.enum(['GET', 'POST', 'DELETE']);
const smokeVerificationSchema = z.literal('capabilities_disabled');

const smokeStepSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/u),
    method: smokeMethodSchema,
    path: z.string().min(1).max(240),
    expectedStatuses: z.array(z.number().int().min(100).max(599)).min(1).max(5),
    body: z.record(z.string(), z.unknown()).optional(),
    verification: smokeVerificationSchema.optional(),
  })
  .strict();

export const stagingSmokePlanSchema = z
  .object({
    schemaVersion: z.literal('smart-fitness.staging-smoke-plan.v1'),
    targetEnvironment: z.literal('staging'),
    changeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/u),
    exactBackendSha: z.string().regex(/^[a-f0-9]{40}$/u),
    apiBaseUrl: z.string().url(),
    allowedHostname: z.string().min(1).max(253),
    syntheticFixtureNamespace: z
      .string()
      .regex(/^synthetic-[a-z0-9][a-z0-9-]{2,47}$/u),
    requestTimeoutMs: z.number().int().min(250).max(15_000).default(5_000),
    maxSteps: z.number().int().min(1).max(20).default(12),
    capabilitiesMustRemainDisabled: z.literal(true),
    steps: z.array(smokeStepSchema).min(1).max(20),
  })
  .strict();

export type StagingSmokePlan = z.infer<typeof stagingSmokePlanSchema>;
export type StagingSmokeStep = z.infer<typeof smokeStepSchema>;

type StagingSmokeVerification = z.infer<typeof smokeVerificationSchema>;

export type StagingSmokeRequest = {
  method: StagingSmokeStep['method'];
  url: string;
  timeoutMs: number;
  body?: Record<string, unknown>;
  verification?: StagingSmokeVerification;
};

export type StagingSmokeResponse = {
  status: number;
  body?: unknown;
};

export type StagingSmokeTransport = (
  request: StagingSmokeRequest,
) => Promise<StagingSmokeResponse>;

export type StagingSmokeEvidenceStep = {
  id: string;
  method: StagingSmokeStep['method'];
  path: string;
  status: number | null;
  outcome: 'passed' | 'failed';
  failureCategory?: 'transport' | 'unexpected_status' | 'verification_failed';
  durationMs: number;
};

export type StagingSmokeEvidence = {
  schemaVersion: 'smart-fitness.staging-smoke-evidence.v1';
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  capabilitiesRemainedDisabled: boolean;
  steps: StagingSmokeEvidenceStep[];
};

const forbiddenHostnames = new Set([
  'api.peptonio.com',
  'localhost',
  'localhost.localdomain',
]);

const capabilityKeys = [
  'managedAvatars',
  'workoutPostImages',
  'mediaModeration',
  'immutableMediaDelivery',
  'passwordReset',
] as const;

const MAX_VERIFICATION_RESPONSE_BYTES = 64 * 1024;

const privateIpv4 = (hostname: string): boolean => {
  const octets = hostname.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value))) {
    return false;
  }
  const first = octets[0];
  const second = octets[1];
  if (first === undefined || second === undefined) return false;

  return (
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
};

const validateBaseUrl = (plan: StagingSmokePlan): URL => {
  const url = new URL(plan.apiBaseUrl);
  const hostname = url.hostname.toLowerCase();
  const allowedHostname = plan.allowedHostname.toLowerCase();

  if (url.protocol !== 'https:') {
    throw new Error('staging smoke requires HTTPS');
  }
  if (url.username || url.password) {
    throw new Error('staging smoke URL must not contain credentials');
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(
      'staging smoke base URL must not contain path, query, or hash',
    );
  }
  if (hostname !== allowedHostname) {
    throw new Error(
      'staging smoke hostname does not match the allowed hostname',
    );
  }
  if (forbiddenHostnames.has(hostname)) {
    throw new Error('staging smoke refuses production and local hostnames');
  }
  if (isIP(hostname) !== 0 || privateIpv4(hostname)) {
    throw new Error('staging smoke requires an approved DNS hostname');
  }

  return url;
};

const validateStep = (
  step: StagingSmokeStep,
  fixtureNamespace: string,
): void => {
  if (step.path !== '/health' && !step.path.startsWith('/v1/')) {
    throw new Error(`smoke step ${step.id} uses an unsupported path`);
  }
  if (
    step.path.includes('://') ||
    step.path.includes('..') ||
    /[?#\\]/u.test(step.path)
  ) {
    throw new Error(`smoke step ${step.id} uses an unsafe path`);
  }
  if (step.method === 'GET' && step.body !== undefined) {
    throw new Error(`smoke step ${step.id} must not attach a GET body`);
  }
  if (step.verification === 'capabilities_disabled') {
    if (
      step.method !== 'GET' ||
      step.path !== '/v1/capabilities' ||
      !step.expectedStatuses.includes(200)
    ) {
      throw new Error(
        'capability verification must use GET /v1/capabilities and expect 200',
      );
    }
  }
  if (step.method !== 'GET') {
    const fixtureReference = JSON.stringify({
      path: step.path,
      body: step.body ?? null,
    });
    if (!fixtureReference.includes(fixtureNamespace)) {
      throw new Error(
        `smoke step ${step.id} mutation must reference the synthetic fixture namespace`,
      );
    }
  }
};

export const stagingSmokeConfirmation = (plan: StagingSmokePlan): string =>
  `STAGING:${plan.changeId}:${plan.exactBackendSha}`;

export const parseStagingSmokePlan = (input: unknown): StagingSmokePlan => {
  const plan = stagingSmokePlanSchema.parse(input);
  validateBaseUrl(plan);
  if (plan.steps.length > plan.maxSteps) {
    throw new Error('staging smoke plan exceeds its declared step limit');
  }
  for (const step of plan.steps) {
    validateStep(step, plan.syntheticFixtureNamespace);
  }

  const capabilityChecks = plan.steps.filter(
    (step) => step.verification === 'capabilities_disabled',
  );
  if (capabilityChecks.length !== 1) {
    throw new Error(
      'staging smoke plan requires exactly one disabled-capability verification',
    );
  }

  return plan;
};

const readBoundedJson = async (response: Response): Promise<unknown> => {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (
      !Number.isInteger(parsedLength) ||
      parsedLength < 0 ||
      parsedLength > MAX_VERIFICATION_RESPONSE_BYTES
    ) {
      throw new Error('staging smoke verification response is oversized');
    }
  }
  if (!response.body) {
    throw new Error('staging smoke verification response body is missing');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_VERIFICATION_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('staging smoke verification response is oversized');
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(text) as unknown;
};

const verifyCapabilitiesDisabled = (body: unknown): boolean => {
  const parsed = appCapabilitiesResponseSchema.parse(body);
  return capabilityKeys.every(
    (key) => parsed.capabilities[key].enabled === false,
  );
};

const defaultTransport: StagingSmokeTransport = async (request) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), request.timeoutMs);
  try {
    const init: RequestInit = {
      method: request.method,
      redirect: 'error',
      signal: controller.signal,
    };
    if (request.body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(request.body);
    }

    const response = await fetch(request.url, init);
    if (
      request.verification === 'capabilities_disabled' &&
      response.status === 200
    ) {
      return { status: response.status, body: await readBoundedJson(response) };
    }
    return { status: response.status };
  } finally {
    clearTimeout(timeout);
  }
};

export const runStagingSmoke = async ({
  plan: input,
  confirmation,
  transport = defaultTransport,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
}: {
  plan: unknown;
  confirmation: string;
  transport?: StagingSmokeTransport;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingSmokeEvidence> => {
  const plan = parseStagingSmokePlan(input);
  if (confirmation !== stagingSmokeConfirmation(plan)) {
    throw new Error(
      'staging smoke confirmation does not match target, change, and SHA',
    );
  }

  const baseUrl = validateBaseUrl(plan);
  const startedAt = now().toISOString();
  const evidenceSteps: StagingSmokeEvidenceStep[] = [];
  let capabilitiesVerifiedDisabled = false;

  for (const step of plan.steps) {
    const started = monotonicNow();
    try {
      const response = await transport({
        method: step.method,
        url: new URL(step.path, baseUrl).toString(),
        timeoutMs: plan.requestTimeoutMs,
        ...(step.body ? { body: step.body } : {}),
        ...(step.verification ? { verification: step.verification } : {}),
      });
      const statusPassed = step.expectedStatuses.includes(response.status);
      let verificationPassed = true;
      if (statusPassed && step.verification === 'capabilities_disabled') {
        try {
          verificationPassed = verifyCapabilitiesDisabled(response.body);
        } catch {
          verificationPassed = false;
        }
        capabilitiesVerifiedDisabled = verificationPassed;
      }
      const passed = statusPassed && verificationPassed;
      evidenceSteps.push({
        id: step.id,
        method: step.method,
        path: step.path,
        status: response.status,
        outcome: passed ? 'passed' : 'failed',
        ...(passed
          ? {}
          : {
              failureCategory: statusPassed
                ? ('verification_failed' as const)
                : ('unexpected_status' as const),
            }),
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      if (!passed) break;
    } catch {
      evidenceSteps.push({
        id: step.id,
        method: step.method,
        path: step.path,
        status: null,
        outcome: 'failed',
        failureCategory: 'transport',
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      break;
    }
  }

  const outcome =
    capabilitiesVerifiedDisabled &&
    evidenceSteps.length === plan.steps.length &&
    evidenceSteps.every((step) => step.outcome === 'passed')
      ? 'passed'
      : 'failed';

  return {
    schemaVersion: 'smart-fitness.staging-smoke-evidence.v1',
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: baseUrl.hostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    startedAt,
    completedAt: now().toISOString(),
    outcome,
    capabilitiesRemainedDisabled: capabilitiesVerifiedDisabled,
    steps: evidenceSteps,
  };
};
