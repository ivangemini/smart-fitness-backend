import { describe, expect, it } from 'vitest';

import {
  APP_CAPABILITIES_SCHEMA_VERSION,
  appCapabilitiesResponseSchema,
  buildProviderCapability,
} from './contracts.js';

const disabledCapability = buildProviderCapability({
  sourceSupported: true,
  configured: false,
  ready: false,
  enabled: false,
});

const buildResponse = () => ({
  capabilities: {
    schemaVersion: APP_CAPABILITIES_SCHEMA_VERSION,
    managedAvatars: disabledCapability,
    workoutPostImages: disabledCapability,
    mediaModeration: disabledCapability,
    immutableMediaDelivery: disabledCapability,
    passwordReset: disabledCapability,
  },
});

describe('app capability contracts', () => {
  it('represents source support, configuration, readiness, and enablement separately', () => {
    expect(
      buildProviderCapability({
        sourceSupported: true,
        configured: true,
        ready: false,
        enabled: true,
      }),
    ).toEqual({
      schemaVersion: 1,
      sourceSupported: true,
      configured: true,
      ready: false,
      enabled: true,
      state: 'temporarily_unavailable',
    });
  });

  it('accepts only the exact versioned response shape', () => {
    expect(appCapabilitiesResponseSchema.parse(buildResponse())).toEqual(
      buildResponse(),
    );
    expect(() =>
      appCapabilitiesResponseSchema.parse({
        ...buildResponse(),
        provider: 'private',
      }),
    ).toThrow();
    expect(() =>
      appCapabilitiesResponseSchema.parse({
        capabilities: {
          ...buildResponse().capabilities,
          schemaVersion: 2,
        },
      }),
    ).toThrow();
  });

  it('rejects internally inconsistent readiness state', () => {
    expect(() =>
      appCapabilitiesResponseSchema.parse({
        capabilities: {
          ...buildResponse().capabilities,
          passwordReset: {
            ...disabledCapability,
            configured: false,
            ready: true,
            enabled: true,
            state: 'available',
          },
        },
      }),
    ).toThrow();
  });
});
