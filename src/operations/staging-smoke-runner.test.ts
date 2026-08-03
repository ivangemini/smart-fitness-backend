import { describe, expect, it, vi } from 'vitest';

import {
  parseStagingSmokePlan,
  runStagingSmoke,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const backendSha = 'a'.repeat(40);

const disabledCapability = {
  schemaVersion: 1 as const,
  sourceSupported: true,
  configured: true,
  ready: true,
  enabled: false,
  state: 'disabled' as const,
};

const disabledCapabilitiesResponse = {
  capabilities: {
    schemaVersion: 1 as const,
    managedAvatars: disabledCapability,
    workoutPostImages: disabledCapability,
    mediaModeration: disabledCapability,
    immutableMediaDelivery: disabledCapability,
    passwordReset: disabledCapability,
  },
};

const createPlan = (
  overrides: Partial<StagingSmokePlan> = {},
): StagingSmokePlan => ({
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'release-2026-08-03',
  exactBackendSha: backendSha,
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-release-2026-08-03',
  requestTimeoutMs: 1_000,
  maxSteps: 4,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'health',
      method: 'GET',
      path: '/health',
      expectedStatuses: [200],
    },
    {
      id: 'capabilities-disabled',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
    {
      id: 'synthetic-create',
      method: 'POST',
      path: '/v1/smoke/synthetic',
      expectedStatuses: [200, 201],
      body: { fixtureId: 'synthetic-release-2026-08-03-item-1' },
    },
  ],
  ...overrides,
});

describe('staging smoke runner', () => {
  it('runs bounded steps and emits privacy-safe verified evidence', async () => {
    const plan = createPlan();
    const transport = vi
      .fn()
      .mockResolvedValueOnce({ status: 200, body: { secret: 'not retained' } })
      .mockResolvedValueOnce({
        status: 200,
        body: disabledCapabilitiesResponse,
      })
      .mockResolvedValueOnce({ status: 201, body: { id: 'not retained' } });
    const clock = vi
      .fn<() => number>()
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(18)
      .mockReturnValueOnce(20)
      .mockReturnValueOnce(25)
      .mockReturnValueOnce(30)
      .mockReturnValueOnce(41);
    const dates = [
      new Date('2026-08-03T10:00:00.000Z'),
      new Date('2026-08-03T10:00:01.000Z'),
    ];

    const evidence = await runStagingSmoke({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      transport,
      monotonicNow: clock,
      now: () => dates.shift() ?? new Date('2026-08-03T10:00:01.000Z'),
    });

    expect(evidence.outcome).toBe('passed');
    expect(evidence.capabilitiesRemainedDisabled).toBe(true);
    expect(evidence.apiHostname).toBe('staging-api.example.test');
    expect(evidence.steps).toEqual([
      {
        id: 'health',
        method: 'GET',
        path: '/health',
        status: 200,
        outcome: 'passed',
        durationMs: 8,
      },
      {
        id: 'capabilities-disabled',
        method: 'GET',
        path: '/v1/capabilities',
        status: 200,
        outcome: 'passed',
        durationMs: 5,
      },
      {
        id: 'synthetic-create',
        method: 'POST',
        path: '/v1/smoke/synthetic',
        status: 201,
        outcome: 'passed',
        durationMs: 11,
      },
    ]);
    expect(JSON.stringify(evidence)).not.toContain('secret');
    expect(JSON.stringify(evidence)).not.toContain('not retained');
    expect(JSON.stringify(evidence)).not.toContain('sourceSupported');
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it('fails closed for production, local, IP, and mismatched hosts', () => {
    for (const overrides of [
      {
        apiBaseUrl: 'https://api.peptonio.com',
        allowedHostname: 'api.peptonio.com',
      },
      { apiBaseUrl: 'https://localhost', allowedHostname: 'localhost' },
      { apiBaseUrl: 'https://127.0.0.1', allowedHostname: '127.0.0.1' },
      {
        apiBaseUrl: 'https://staging-api.example.test',
        allowedHostname: 'other.example.test',
      },
    ]) {
      expect(() => parseStagingSmokePlan(createPlan(overrides))).toThrow();
    }
  });

  it('requires an exact target, change, and SHA confirmation', async () => {
    const plan = createPlan();
    const transport = vi.fn();

    await expect(
      runStagingSmoke({ plan, confirmation: 'STAGING:wrong', transport }),
    ).rejects.toThrow('confirmation');
    expect(transport).not.toHaveBeenCalled();
  });

  it('requires synthetic fixture references for every mutation', () => {
    const unsafePost = createPlan({
      steps: [
        createPlan().steps[1]!,
        {
          id: 'unsafe-create',
          method: 'POST',
          path: '/v1/smoke/synthetic',
          expectedStatuses: [201],
          body: { fixtureId: 'real-user-item' },
        },
      ],
    });
    expect(() => parseStagingSmokePlan(unsafePost)).toThrow(
      'synthetic fixture namespace',
    );

    const unsafeDelete = createPlan({
      steps: [
        createPlan().steps[1]!,
        {
          id: 'unsafe-delete',
          method: 'DELETE',
          path: '/v1/media/real-user-item',
          expectedStatuses: [204],
        },
      ],
    });
    expect(() => parseStagingSmokePlan(unsafeDelete)).toThrow(
      'synthetic fixture namespace',
    );
  });

  it('requires exactly one strict disabled-capability verification', () => {
    const withoutVerification = createPlan({
      steps: [createPlan().steps[0]!, createPlan().steps[2]!],
    });
    expect(() => parseStagingSmokePlan(withoutVerification)).toThrow(
      'exactly one disabled-capability verification',
    );

    const invalidVerification = createPlan({
      steps: [
        {
          id: 'capabilities-disabled',
          method: 'GET',
          path: '/v1/other',
          expectedStatuses: [200],
          verification: 'capabilities_disabled',
        },
      ],
    });
    expect(() => parseStagingSmokePlan(invalidVerification)).toThrow(
      'GET /v1/capabilities',
    );
  });

  it('fails when the strict capability response reports an enabled product', async () => {
    const plan = createPlan();
    const transport = vi
      .fn()
      .mockResolvedValueOnce({ status: 200 })
      .mockResolvedValueOnce({
        status: 200,
        body: {
          capabilities: {
            ...disabledCapabilitiesResponse.capabilities,
            passwordReset: {
              ...disabledCapability,
              enabled: true,
              state: 'available',
            },
          },
        },
      });

    const evidence = await runStagingSmoke({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.capabilitiesRemainedDisabled).toBe(false);
    expect(evidence.steps).toHaveLength(2);
    expect(evidence.steps[1]).toMatchObject({
      status: 200,
      outcome: 'failed',
      failureCategory: 'verification_failed',
    });
    expect(JSON.stringify(evidence)).not.toContain('passwordReset');
  });

  it('stops after the first unexpected status', async () => {
    const plan = createPlan();
    const transport = vi.fn().mockResolvedValue({ status: 503 });

    const evidence = await runStagingSmoke({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.capabilitiesRemainedDisabled).toBe(false);
    expect(evidence.steps).toHaveLength(1);
    expect(evidence.steps[0]).toMatchObject({
      status: 503,
      outcome: 'failed',
      failureCategory: 'unexpected_status',
    });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('records transport failure without leaking the thrown error', async () => {
    const plan = createPlan();
    const transport = vi
      .fn()
      .mockRejectedValue(new Error('token=private-provider-secret'));

    const evidence = await runStagingSmoke({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.steps[0]).toMatchObject({
      status: null,
      outcome: 'failed',
      failureCategory: 'transport',
    });
    expect(JSON.stringify(evidence)).not.toContain('private-provider-secret');
  });

  it('enforces declared and absolute step limits', () => {
    const tooManyForPlan = createPlan({ maxSteps: 2 });
    expect(() => parseStagingSmokePlan(tooManyForPlan)).toThrow('step limit');

    const repeatedSteps = Array.from({ length: 21 }, (_, index) => ({
      id: `health-${index}`,
      method: 'GET' as const,
      path: '/health',
      expectedStatuses: [200],
    }));
    expect(() =>
      parseStagingSmokePlan({
        ...createPlan(),
        maxSteps: 20,
        steps: repeatedSteps,
      }),
    ).toThrow();
  });
});
