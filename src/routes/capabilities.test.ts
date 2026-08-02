import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  APP_CAPABILITIES_SCHEMA_VERSION,
  buildProviderCapability,
} from '../modules/capabilities/index.js';
import { registerCapabilityRoutes } from './capabilities.js';

const apps: ReturnType<typeof Fastify>[] = [];

const buildDisabledCapability = () =>
  buildProviderCapability({
    sourceSupported: true,
    configured: false,
    ready: false,
    enabled: false,
  });

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('GET /v1/capabilities', () => {
  it('returns the privacy-safe contract without authentication', async () => {
    const app = Fastify();
    apps.push(app);
    const disabled = buildDisabledCapability();
    registerCapabilityRoutes(app, {
      schemaVersion: APP_CAPABILITIES_SCHEMA_VERSION,
      managedAvatars: disabled,
      workoutPostImages: disabled,
      mediaModeration: disabled,
      immutableMediaDelivery: disabled,
      passwordReset: disabled,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/capabilities',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      capabilities: {
        schemaVersion: 1,
        managedAvatars: disabled,
        workoutPostImages: disabled,
        mediaModeration: disabled,
        immutableMediaDelivery: disabled,
        passwordReset: disabled,
      },
    });
  });
});
