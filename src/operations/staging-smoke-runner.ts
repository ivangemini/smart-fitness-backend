import { isIP } from 'node:net';

import { z } from 'zod';

const smokeMethodSchema = z.enum(['GET', 'POST', 'DELETE']);

const smokeStepSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/u),
    method: smokeMethodSchema,
    path: z.string().min(1).max(240),
    expectedStatuses: z.array(z.number().int().min(100).max(599)).min(1).max(5),
    body: z.record(z.string(), z.unknown()).optional(),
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

export type StagingSmokeRequest = {
  method: StagingSmokeStep['method'];
  url: string;
  timeoutMs: number;
  body?: Record<string, unknown>;
};

export type StagingSmokeResponse = {
  status: number;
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
  failureCategory?: 'transport' | 'unexpected_status';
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
  capabilitiesRemainedDisabled: true;
  steps: StagingSmokeEvidenceStep[];
};

const forbiddenHostnames = new Set([
  'api.peptonio.com',
  'localhost',
  'localhost.localdomain',
]);

const privateIpv4 = (hostname: string): boolean => {
  const octets = hostname.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value))) {
    return false;
  }
  const [first, second] = octets;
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

  if (url.protocol !== 'https:')
    throw new Error('staging smoke requires HTTPS');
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
  if (!step.path.startsWith('/health') && !step.path.startsWith('/v1/')) {
    throw new Error(`smoke step ${step.id} uses an unsupported path`);
  }
  if (step.path.includes('://') || step.path.includes('..')) {
    throw new Error(`smoke step ${step.id} uses an unsafe path`);
  }
  if (step.method === 'GET' && step.body !== undefined) {
    throw new Error(`smoke step ${step.id} must not attach a GET body`);
  }
  if (step.body !== undefined) {
    const serialized = JSON.stringify(step.body);
    if (!serialized.includes(fixtureNamespace)) {
      throw new Error(
        `smoke step ${step.id} body must reference the synthetic fixture namespace`,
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
  for (const step of plan.steps)
    validateStep(step, plan.syntheticFixtureNamespace);
  return plan;
};

const defaultTransport: StagingSmokeTransport = async (request) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), request.timeoutMs);
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.body
        ? { 'content-type': 'application/json' }
        : undefined,
      body: request.body ? JSON.stringify(request.body) : undefined,
      redirect: 'error',
      signal: controller.signal,
    });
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

  for (const step of plan.steps) {
    const started = monotonicNow();
    try {
      const response = await transport({
        method: step.method,
        url: new URL(step.path, baseUrl).toString(),
        timeoutMs: plan.requestTimeoutMs,
        ...(step.body ? { body: step.body } : {}),
      });
      const passed = step.expectedStatuses.includes(response.status);
      evidenceSteps.push({
        id: step.id,
        method: step.method,
        path: step.path,
        status: response.status,
        outcome: passed ? 'passed' : 'failed',
        ...(passed ? {} : { failureCategory: 'unexpected_status' as const }),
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
    capabilitiesRemainedDisabled: true,
    steps: evidenceSteps,
  };
};
